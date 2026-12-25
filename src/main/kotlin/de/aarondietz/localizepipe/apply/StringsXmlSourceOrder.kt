package de.aarondietz.localizepipe.apply

import org.w3c.dom.Document
import org.w3c.dom.Node
import org.xml.sax.InputSource
import java.io.StringReader
import javax.xml.parsers.DocumentBuilderFactory

enum class SourceOrderFailureKind {
    MISSING,
    EMPTY,
    MALFORMED,
    DOCTYPE,
    DUPLICATE_SOURCE,
}

sealed class SourceOrderExtraction {
    data class Success(val keys: List<String>) : SourceOrderExtraction()
    data class Missing(val message: String) : SourceOrderExtraction()
    data class Empty(val message: String) : SourceOrderExtraction()
    data class Failed(
        val kind: SourceOrderFailureKind,
        val message: String,
        val duplicates: List<String> = emptyList(),
    ) : SourceOrderExtraction()
}

data class SourceOrderRewriteResult(
    val text: String,
    val changed: Boolean,
    val error: String? = null,
)

/**
 * Pure, read-only helper for preserving the base values/strings.xml entry order in translation
 * files. Rewrites are raw-slice based: XML declarations, formatting, attributes, comments,
 * inline markup, CDATA and entities are never reserialized through a DOM.
 */
object StringsXmlSourceOrder {
    fun extractSourceOrder(sourceXml: String?): SourceOrderExtraction {
        if (sourceXml == null) {
            return SourceOrderExtraction.Missing("Base values/strings.xml is missing.")
        }
        if (sourceXml.removePrefix("\uFEFF").isBlank()) {
            return SourceOrderExtraction.Empty("Base values/strings.xml is empty.")
        }
        return when (val parsed = parseDocument(sourceXml)) {
            is ParsedDocument.Failure -> SourceOrderExtraction.Failed(parsed.kind, parsed.message)
            is ParsedDocument.Success -> {
                val root = parsed.document.documentElement
                    ?: return SourceOrderExtraction.Failed(SourceOrderFailureKind.MALFORMED, "XML has no root element.")
                val rootProblem = rootContentProblem(root)
                if (rootProblem != null) {
                    return SourceOrderExtraction.Failed(SourceOrderFailureKind.MALFORMED, rootProblem)
                }
                val keys = ArrayList<String>()
                val duplicates = LinkedHashSet<String>()
                val seen = HashSet<String>()
                val children = root.childNodes
                for (index in 0 until children.length) {
                    val child = children.item(index)
                    if (child.nodeType != Node.ELEMENT_NODE) continue
                    if (child.localNameOrTag() != "string") continue
                    val key = child.attributes?.getNamedItem("name")?.nodeValue?.trim().orEmpty()
                    if (key.isEmpty()) continue
                    if (!seen.add(key)) duplicates += key else keys += key
                }
                if (duplicates.isNotEmpty()) {
                    SourceOrderExtraction.Failed(
                        SourceOrderFailureKind.DUPLICATE_SOURCE,
                        "Base values/strings.xml has duplicate string keys: ${duplicates.joinToString(", ")}",
                        duplicates.toList(),
                    )
                } else if (keys.isEmpty()) {
                    SourceOrderExtraction.Empty("Base values/strings.xml contains no named <string> entries.")
                } else {
                    SourceOrderExtraction.Success(keys)
                }
            }
        }
    }

    fun reorderStringsXml(xmlText: String, sourceKeys: List<String>): SourceOrderRewriteResult {
        if (xmlText.removePrefix("\uFEFF").isBlank()) {
            return SourceOrderRewriteResult(xmlText, changed = false, error = "Target strings.xml is empty.")
        }
        when (val parsed = parseDocument(xmlText)) {
            is ParsedDocument.Failure -> return SourceOrderRewriteResult(xmlText, changed = false, error = parsed.message)
            is ParsedDocument.Success -> {
                val root = parsed.document.documentElement
                    ?: return SourceOrderRewriteResult(xmlText, changed = false, error = "Target XML has no root element.")
                val rootProblem = rootContentProblem(root)
                if (rootProblem != null) {
                    return SourceOrderRewriteResult(xmlText, changed = false, error = rootProblem)
                }
            }
        }

        val rootOpen = findRootOpen(xmlText)
            ?: return SourceOrderRewriteResult(xmlText, changed = false, error = "Target strings.xml has an unsupported root structure.")
        if (rootOpen.tag.localName != "resources") {
            return SourceOrderRewriteResult(xmlText, changed = false, error = "Target root element is not <resources>.")
        }
        if (rootOpen.tag.selfClosing) {
            return SourceOrderRewriteResult(xmlText, changed = false)
        }

        val scan = scanRootContent(xmlText, rootOpen)
            ?: return SourceOrderRewriteResult(xmlText, changed = false, error = "Target strings.xml has unsupported content outside top-level elements.")
        val keyedBlocks = scan.slots.mapNotNull { slot ->
            val stringSlot = slot as? TopLevelSlot.StringEntry ?: return@mapNotNull null
            stringSlot
        }
        if (keyedBlocks.isEmpty()) {
            return SourceOrderRewriteResult(xmlText, changed = false)
        }

        val orderedBlocks = orderStringBlocks(keyedBlocks, sourceKeys)
        val rebuilt = StringBuilder(xmlText.length)
        rebuilt.append(xmlText, 0, rootOpen.tag.end)
        var orderedIndex = 0
        for (slot in scan.slots) {
            if (slot is TopLevelSlot.StringEntry) {
                rebuilt.append(orderedBlocks[orderedIndex++])
            } else {
                rebuilt.append((slot as TopLevelSlot.Fixed).raw)
            }
        }
        rebuilt.append(xmlText, scan.trailingStart, xmlText.length)
        val result = rebuilt.toString()
        return SourceOrderRewriteResult(result, changed = result != xmlText)
    }

    private fun orderStringBlocks(blocks: List<TopLevelSlot.StringEntry>, sourceKeys: List<String>): List<String> {
        val sourceSet = sourceKeys.toSet()
        val byKey = LinkedHashMap<String, ArrayDeque<String>>()
        for (block in blocks) {
            byKey.getOrPut(block.key) { ArrayDeque() }.addLast(block.raw)
        }
        val ordered = ArrayList<String>(blocks.size)
        for (key in sourceKeys) {
            val queue = byKey[key] ?: continue
            while (queue.isNotEmpty()) ordered += queue.removeFirst()
        }
        for (block in blocks) {
            if (block.key in sourceSet) continue
            ordered += block.raw
        }
        return ordered
    }

    private fun rootContentProblem(root: org.w3c.dom.Element): String? {
        val children = root.childNodes
        for (index in 0 until children.length) {
            val child = children.item(index)
            when (child.nodeType) {
                Node.TEXT_NODE -> if (child.nodeValue.orEmpty().any { !isXmlWhitespace(it) }) {
                    return "Target <resources> contains non-whitespace text outside string resources."
                }
                Node.CDATA_SECTION_NODE -> return "Target <resources> contains CDATA outside string resources."
                Node.ENTITY_REFERENCE_NODE -> return "Target XML contains an entity reference outside string resources."
            }
        }
        return null
    }

    private fun parseDocument(xmlText: String): ParsedDocument {
        val body = xmlText.removePrefix("\uFEFF")
        if (hasDoctypeOutsideComments(body)) {
            return ParsedDocument.Failure(SourceOrderFailureKind.DOCTYPE, "XML DOCTYPE declarations are not supported.")
        }
        return try {
            val factory = DocumentBuilderFactory.newInstance()
            factory.isNamespaceAware = true
            factory.isXIncludeAware = false
            factory.isExpandEntityReferences = false
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
            factory.setFeature("http://xml.org/sax/features/external-general-entities", false)
            factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false)
            factory.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false)
            val builder = factory.newDocumentBuilder()
            val document = builder.parse(InputSource(StringReader(body)))
            val root = document.documentElement
                ?: return ParsedDocument.Failure(SourceOrderFailureKind.MALFORMED, "XML has no root element.")
            if (root.localNameOrTag() != "resources") {
                return ParsedDocument.Failure(SourceOrderFailureKind.MALFORMED, "Root element is not <resources>.")
            }
            ParsedDocument.Success(document)
        } catch (error: Exception) {
            val message = error.message?.takeIf { it.isNotBlank() } ?: error.javaClass.simpleName
            ParsedDocument.Failure(SourceOrderFailureKind.MALFORMED, "XML is malformed: $message")
        }
    }

    private fun hasDoctypeOutsideComments(xml: String): Boolean {
        var index = 0
        while (index < xml.length) {
            val lt = xml.indexOf('<', index)
            if (lt < 0) return false
            when {
                xml.startsWith("<!--", lt) -> {
                    val end = xml.indexOf("-->", lt + 4)
                    if (end < 0) return false
                    index = end + 3
                }
                xml.startsWith("<![CDATA[", lt) -> {
                    val end = xml.indexOf("]]>", lt + 9)
                    if (end < 0) return false
                    index = end + 3
                }
                xml.startsWith("<?", lt) -> {
                    val end = xml.indexOf("?>", lt + 2)
                    if (end < 0) return false
                    index = end + 2
                }
                xml.regionMatches(lt, "<!DOCTYPE", 0, 9, ignoreCase = true) -> return true
                else -> index = lt + 1
            }
        }
        return false
    }

    private fun findRootOpen(xml: String): RootOpen? {
        var index = if (xml.startsWith('\uFEFF')) 1 else 0
        while (index < xml.length) {
            while (index < xml.length && isXmlWhitespace(xml[index])) index++
            if (index >= xml.length || xml[index] != '<') return null
            when {
                xml.startsWith("<!--", index) -> {
                    val end = xml.indexOf("-->", index + 4)
                    if (end < 0) return null
                    index = end + 3
                }
                xml.startsWith("<?", index) -> {
                    val end = xml.indexOf("?>", index + 2)
                    if (end < 0) return null
                    index = end + 2
                }
                xml.startsWith("<!", index) || xml.startsWith("</", index) -> return null
                else -> {
                    val tag = parseTagOpen(xml, index) ?: return null
                    return RootOpen(tag)
                }
            }
        }
        return null
    }

    private fun scanRootContent(xml: String, rootOpen: RootOpen): RootContentScan? {
        val slots = mutableListOf<TopLevelSlot>()
        var pos = rootOpen.tag.end
        var lastBlockEnd = pos
        var closingStart = -1
        while (pos < xml.length) {
            val lt = xml.indexOf('<', pos)
            if (lt < 0) return null
            for (i in pos until lt) {
                if (!isXmlWhitespace(xml[i])) return null
            }
            when {
                xml.startsWith("<!--", lt) -> {
                    val end = xml.indexOf("-->", lt + 4)
                    if (end < 0) return null
                    pos = end + 3
                }
                xml.startsWith("<![CDATA[", lt) -> return null
                xml.startsWith("<?", lt) -> {
                    val end = xml.indexOf("?>", lt + 2)
                    if (end < 0) return null
                    pos = end + 2
                }
                xml.startsWith("</", lt) -> {
                    val closeEnd = findTagEnd(xml, lt) ?: return null
                    val rawName = xml.substring(lt + 2, closeEnd - 1).trim()
                    if (rawName.substringAfterLast(':') != "resources") return null
                    closingStart = lt
                    break
                }
                xml.startsWith("<!", lt) -> return null
                else -> {
                    val opening = parseTagOpen(xml, lt) ?: return null
                    val elementEnd = findElementEnd(xml, opening) ?: return null
                    val rawBlock = xml.substring(lastBlockEnd, elementEnd)
                    if (opening.localName == "string") {
                        val key = opening.nameAttribute?.takeIf { it.isNotBlank() }
                        if (key != null) {
                            slots += TopLevelSlot.StringEntry(key, rawBlock)
                        } else {
                            slots += TopLevelSlot.Fixed(rawBlock)
                        }
                    } else {
                        slots += TopLevelSlot.Fixed(rawBlock)
                    }
                    lastBlockEnd = elementEnd
                    pos = elementEnd
                }
            }
        }
        if (closingStart < 0) return null
        return RootContentScan(slots, lastBlockEnd)
    }

    private sealed class TopLevelSlot {
        data class StringEntry(val key: String, val raw: String) : TopLevelSlot()
        data class Fixed(val raw: String) : TopLevelSlot()
    }

    private data class RootContentScan(val slots: List<TopLevelSlot>, val trailingStart: Int)

    private data class RootOpen(val tag: ParsedTag)

    private data class ParsedTag(
        val localName: String,
        val selfClosing: Boolean,
        val nameAttribute: String?,
        val end: Int,
    )

    private sealed class ParsedDocument {
        data class Success(val document: Document) : ParsedDocument()
        data class Failure(val kind: SourceOrderFailureKind, val message: String) : ParsedDocument()
    }

    private fun parseTagOpen(xml: String, start: Int): ParsedTag? {
        val end = findTagEnd(xml, start) ?: return null
        var index = start + 1
        while (index < end - 1 && isXmlWhitespace(xml[index])) index++
        val nameStart = index
        while (index < end - 1 && !isXmlWhitespace(xml[index]) && xml[index] != '>' && xml[index] != '/') index++
        if (index == nameStart) return null
        val rawName = xml.substring(nameStart, index)
        val localName = rawName.substringAfterLast(':')
        val selfClosing = xml.substring(start, end).dropLast(1).trimEnd().endsWith("/")
        var nameAttribute: String? = null
        val attrLimit = if (selfClosing) end - 2 else end - 1
        while (index < attrLimit) {
            while (index < attrLimit && isXmlWhitespace(xml[index])) index++
            if (index >= attrLimit) break
            val attrStart = index
            while (index < attrLimit && !isXmlWhitespace(xml[index]) && xml[index] != '=') index++
            if (index == attrStart) return null
            val attrName = xml.substring(attrStart, index)
            while (index < attrLimit && isXmlWhitespace(xml[index])) index++
            if (index >= attrLimit || xml[index] != '=') return null
            index++
            while (index < attrLimit && isXmlWhitespace(xml[index])) index++
            if (index >= attrLimit) return null
            val quote = xml[index]
            if (quote != '"' && quote != '\'') return null
            index++
            val valueStart = index
            while (index < attrLimit && xml[index] != quote) index++
            if (index >= attrLimit) return null
            val rawValue = xml.substring(valueStart, index)
            index++
            if (attrName == "name") {
                nameAttribute = decodeXmlEntities(rawValue).trim()
            }
        }
        return ParsedTag(localName, selfClosing, nameAttribute, end)
    }

    private fun findElementEnd(xml: String, opening: ParsedTag): Int? {
        if (opening.selfClosing) return opening.end
        var depth = 1
        var index = opening.end
        while (index < xml.length) {
            val lt = xml.indexOf('<', index)
            if (lt < 0) return null
            when {
                xml.startsWith("<!--", lt) -> {
                    val end = xml.indexOf("-->", lt + 4)
                    if (end < 0) return null
                    index = end + 3
                }
                xml.startsWith("<![CDATA[", lt) -> {
                    val end = xml.indexOf("]]>", lt + 9)
                    if (end < 0) return null
                    index = end + 3
                }
                xml.startsWith("<?", lt) -> {
                    val end = xml.indexOf("?>", lt + 2)
                    if (end < 0) return null
                    index = end + 2
                }
                xml.startsWith("</", lt) -> {
                    val end = findTagEnd(xml, lt) ?: return null
                    depth--
                    if (depth == 0) return end
                    index = end
                }
                xml.startsWith("<!", lt) -> {
                    val end = findTagEnd(xml, lt) ?: return null
                    index = end
                }
                else -> {
                    val nested = parseTagOpen(xml, lt) ?: return null
                    if (!nested.selfClosing) depth++
                    index = nested.end
                }
            }
        }
        return null
    }

    private fun findTagEnd(xml: String, start: Int): Int? {
        if (start >= xml.length || xml[start] != '<') return null
        var quote: Char? = null
        var index = start + 1
        while (index < xml.length) {
            val ch = xml[index]
            if (quote != null) {
                if (ch == quote) quote = null
            } else {
                when (ch) {
                    '"', '\'' -> quote = ch
                    '>' -> return index + 1
                }
            }
            index++
        }
        return null
    }

    private fun decodeXmlEntities(value: String): String {
        if ('&' !in value) return value
        val out = StringBuilder(value.length)
        var index = 0
        while (index < value.length) {
            val ch = value[index]
            if (ch != '&') {
                out.append(ch)
                index++
                continue
            }
            val semicolon = value.indexOf(';', index + 1)
            if (semicolon < 0 || semicolon - index > 12) {
                out.append(ch)
                index++
                continue
            }
            val entity = value.substring(index + 1, semicolon)
            val decoded = when (entity) {
                "amp" -> "&"
                "lt" -> "<"
                "gt" -> ">"
                "quot" -> "\""
                "apos" -> "'"
                else -> when {
                    entity.startsWith("#x", ignoreCase = true) -> entity.substring(2).toIntOrNull(16)?.let { codePointToString(it) }
                    entity.startsWith("#") -> entity.substring(1).toIntOrNull()?.let { codePointToString(it) }
                    else -> null
                }
            }
            if (decoded == null) {
                out.append(ch)
                index++
            } else {
                out.append(decoded)
                index = semicolon + 1
            }
        }
        return out.toString()
    }

    private fun codePointToString(codePoint: Int): String? =
        if (Character.isValidCodePoint(codePoint)) String(Character.toChars(codePoint)) else null

    private fun Node.localNameOrTag(): String = localName ?: nodeName.substringAfterLast(':')

    private fun isXmlWhitespace(ch: Char): Boolean = ch == ' ' || ch == '\t' || ch == '\r' || ch == '\n'
}
