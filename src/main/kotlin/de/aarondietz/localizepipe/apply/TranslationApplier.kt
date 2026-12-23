package de.aarondietz.localizepipe.apply

import com.intellij.openapi.command.WriteCommandAction
import com.intellij.openapi.components.service
import com.intellij.openapi.diagnostic.Logger
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.progress.ProcessCanceledException
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.text.StringUtil
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VfsUtil
import com.intellij.psi.PsiManager
import com.intellij.psi.xml.XmlFile
import de.aarondietz.localizepipe.model.LanguageAddTarget
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.model.TranslationDeleteTarget
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocaleQualifierUtil
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.scan.StringsXmlValueExtractor
import de.aarondietz.localizepipe.settings.ProjectScanSettingsService

class TranslationApplier(private val project: Project) {
    private val projectScanSettings = project.service<ProjectScanSettingsService>()
    private val sourceChangeMarkerManager = SourceChangeMarkerManager(project)

    fun apply(
        rows: List<StringEntryRow>,
        onProgress: (processedCount: Int, appliedCount: Int) -> Unit = { _, _ -> },
        shouldCancel: () -> Boolean = { false },
    ): ApplyResult {
        val errors = mutableListOf<String>()
        var appliedCount = 0
        var processedCount = 0
        LOG.info("Apply operation started (rows=${rows.size})")

        WriteCommandAction.writeCommandAction(project)
            .withName("Apply AI XML Localizations")
            .run<Throwable> {
                for (row in rows) {
                    if (shouldCancel()) {
                        throw ProcessCanceledException()
                    }
                    val proposed = row.proposedText
                    if (proposed.isNullOrBlank()) {
                        processedCount++
                        onProgress(processedCount, appliedCount)
                        continue
                    }

                    try {
                        val localeFile = ensureLocaleFile(row)
                        val wasApplied = upsertString(
                            localeFile = localeFile,
                            key = row.key,
                            translatedText = proposed,
                            kind = row.originKind,
                            initialLocalizedText = row.localizedText,
                        )
                        if (wasApplied) {
                            if (projectScanSettings.trackSourceChanges) {
                                sourceChangeMarkerManager.updateHash(
                                    resourceRootPath = row.resourceRootPath,
                                    localeTag = row.localeTag,
                                    key = row.key,
                                    baseText = row.baseText,
                                    localizePipeContext = row.translationContext,
                                )
                            } else {
                                sourceChangeMarkerManager.removeHash(
                                    resourceRootPath = row.resourceRootPath,
                                    localeTag = row.localeTag,
                                    key = row.key,
                                )
                            }
                            appliedCount++
                        }
                    } catch (error: Throwable) {
                        LOG.warn("Failed to apply translation for key='${row.key}' locale='${row.localeTag}'", error)
                        errors += "${row.key} (${row.localeTag}): ${error.message}"
                    }
                    processedCount++
                    onProgress(processedCount, appliedCount)
                }
            }

        LOG.info("Apply operation completed (processed=$processedCount, applied=$appliedCount, errors=${errors.size})")
        return ApplyResult(appliedCount = appliedCount, errors = errors)
    }

    fun deleteTranslations(
        target: TranslationDeleteTarget,
        onProgress: (processedCount: Int, deletedCount: Int) -> Unit = { _, _ -> },
        shouldCancel: () -> Boolean = { false },
    ): ApplyResult {
        val errors = mutableListOf<String>()
        var deletedCount = 0
        var processedCount = 0
        LOG.info("Delete operation started (key='${target.key}', locales=${target.localeEntries.size})")

        WriteCommandAction.writeCommandAction(project)
            .withName("Delete Localized String Entries")
            .run<Throwable> {
                for (localeEntry in target.localeEntries) {
                    if (shouldCancel()) {
                        throw ProcessCanceledException()
                    }

                    try {
                        val localeFile = LocalFileSystem.getInstance().findFileByPath(localeEntry.localeFilePath)
                            ?: error("Locale file not found: ${localeEntry.localeFilePath}")
                        val document = FileDocumentManager.getInstance().getDocument(localeFile)
                        val currentText = document?.text ?: VfsUtil.loadText(localeFile)
                        val (updatedText, wasDeleted) = removeStringText(currentText, target.key)
                        if (wasDeleted) {
                            if (document != null) {
                                document.setText(updatedText)
                                FileDocumentManager.getInstance().saveDocument(document)
                            } else {
                                VfsUtil.saveText(localeFile, updatedText)
                            }
                            sourceChangeMarkerManager.removeHash(
                                resourceRootPath = target.resourceRootPath,
                                localeTag = localeEntry.localeTag,
                                key = target.key,
                            )
                            deletedCount++
                        }
                    } catch (error: Throwable) {
                        LOG.warn("Failed to delete key='${target.key}' locale='${localeEntry.localeTag}'", error)
                        errors += "${target.key} (${localeEntry.localeTag}): ${error.message}"
                    }

                    processedCount++
                    onProgress(processedCount, deletedCount)
                }
            }

        LOG.info("Delete operation completed (processed=$processedCount, deleted=$deletedCount, errors=${errors.size})")
        return ApplyResult(appliedCount = deletedCount, errors = errors)
    }

    fun addLanguage(
        localeTag: String,
        targets: List<LanguageAddTarget>,
        initialSettings: LanguageSettings? = null,
        onProgress: (processedCount: Int, createdCount: Int) -> Unit = { _, _ -> },
        shouldCancel: () -> Boolean = { false },
    ): AddLanguageResult {
        val errors = mutableListOf<String>()
        val normalizedLocaleTag = localeTag.replace('_', '-').trim()
        val folderName = "values-${LocaleQualifierUtil.localeTagToQualifier(normalizedLocaleTag)}".removeSuffix("-")
        var createdCount = 0
        var skippedCount = 0
        var processedCount = 0

        LOG.info("Add language operation started (locale=$normalizedLocaleTag, targets=${targets.size})")

        WriteCommandAction.writeCommandAction(project)
            .withName("Add Translation Language")
            .run<Throwable> {
                for (target in targets) {
                    if (shouldCancel()) {
                        throw ProcessCanceledException()
                    }
                    try {
                        val root = LocalFileSystem.getInstance().findFileByPath(target.resourceRootPath)
                            ?: error("Resource root not found: ${target.resourceRootPath}")
                        val localeFolder = root.findChild(folderName) ?: root.createChildDirectory(this, folderName)
                        val localeFile = localeFolder.findChild("strings.xml")
                        if (localeFile == null) {
                            val createdFile = localeFolder.createChildData(this, "strings.xml")
                            VfsUtil.saveText(createdFile, "<resources>\n</resources>\n")
                            createdCount++
                        } else {
                            if (localeFile.length == 0L) {
                                VfsUtil.saveText(localeFile, "<resources>\n</resources>\n")
                            }
                            skippedCount++
                        }

                        if (initialSettings != null) {
                            applyInitialSettings(target.resourceRootPath, normalizedLocaleTag, initialSettings)
                        }
                    } catch (error: Throwable) {
                        LOG.warn(
                            "Failed to add locale='$normalizedLocaleTag' in resource root='${target.resourceRootPath}'",
                            error,
                        )
                        errors += "${target.resourceRootPath}: ${error.message}"
                    }

                    processedCount++
                    onProgress(processedCount, createdCount)
                }
            }

        LOG.info(
            "Add language operation completed (processed=$processedCount, created=$createdCount, skipped=$skippedCount, errors=${errors.size})",
        )
        return AddLanguageResult(
            createdCount = createdCount,
            skippedCount = skippedCount,
            errors = errors,
        )
    }

    private fun applyInitialSettings(
        resourceRootPath: String,
        localeTag: String,
        initialSettings: LanguageSettings,
    ) {
        val filePath = LocalizePipeSettingsStore.settingsFilePath(resourceRootPath)
        val file = LocalFileSystem.getInstance().findFileByPath(filePath)
        val currentSettings = if (file != null && file.exists()) {
            val raw = runCatching { file.inputStream.bufferedReader().use { it.readText() } }.getOrDefault("")
            LocalizePipeSettingsStore.parse(raw)
        } else {
            LocalizePipeSettings()
        }
        val cleanedSettings = mergeInitialLanguageSettings(currentSettings, localeTag, initialSettings)

        val directoryPath = filePath.substringBeforeLast('/', missingDelimiterValue = "")
        val fileName = filePath.substringAfterLast('/')
        val directory = LocalFileSystem.getInstance().findFileByPath(directoryPath) ?: return
        val targetFile = file ?: directory.createChildData(this, fileName)
        VfsUtil.saveText(targetFile, LocalizePipeSettingsStore.serialize(cleanedSettings))
    }

    private fun ensureLocaleFile(row: StringEntryRow) =
        if (row.localeFilePath != null) {
            LocalFileSystem.getInstance().findFileByPath(row.localeFilePath)
                ?: error("Locale file not found: ${row.localeFilePath}")
        } else {
            val root = LocalFileSystem.getInstance().findFileByPath(row.resourceRootPath)
                ?: error("Resource root not found: ${row.resourceRootPath}")
            val folderName = "values-${row.localeQualifierRaw}".removeSuffix("-")
            val localeFolder = root.findChild(folderName) ?: root.createChildDirectory(this, folderName)
            val localeFile = localeFolder.findChild("strings.xml") ?: localeFolder.createChildData(this, "strings.xml")
            if (localeFile.length == 0L) {
                VfsUtil.saveText(localeFile, "<resources>\n</resources>\n")
            }
            localeFile
        }

    private fun upsertString(
        localeFile: com.intellij.openapi.vfs.VirtualFile,
        key: String,
        translatedText: String,
        kind: ResourceKind,
        initialLocalizedText: String? = null,
    ): Boolean {
        val normalizedText = normalizeForWrite(translatedText, kind)
        val psiManager = PsiManager.getInstance(project)
        var xmlFile = psiManager.findFile(localeFile) as? XmlFile

        val documentManager = FileDocumentManager.getInstance()
        val document = documentManager.getDocument(localeFile)
        val initialText = document?.text ?: (if (localeFile.exists() && localeFile.length > 0) VfsUtil.loadText(localeFile) else "<resources>\n</resources>\n")

        if (xmlFile?.rootTag == null && !initialText.contains("<resources")) {
            val emptyXml = "<resources>\n</resources>\n"
            if (document != null) {
                document.setText(emptyXml)
                FileDocumentManager.getInstance().saveDocument(document)
            } else {
                VfsUtil.saveText(localeFile, emptyXml)
            }
            localeFile.refresh(false, false)
            xmlFile = psiManager.findFile(localeFile) as? XmlFile
        }

        val currentText = document?.text ?: (if (localeFile.exists() && localeFile.length > 0) VfsUtil.loadText(localeFile) else "<resources>\n</resources>\n")

        // Read before write check: If user edited key in the file while job was running, do not overwrite user edit.
        val existingEntries = StringsXmlValueExtractor.extract(currentText)
        val currentFileValue = existingEntries[key]
        if (currentFileValue != null && currentFileValue.isNotBlank() && currentFileValue != initialLocalizedText) {
            LOG.info("Skipping write for key '$key' in ${localeFile.name} because it was edited in file (current: '$currentFileValue', initial: '$initialLocalizedText')")
            return false
        }

        val updatedText = upsertStringText(currentText = currentText, key = key, translatedText = normalizedText)
        if (document != null) {
            document.setText(updatedText)
            FileDocumentManager.getInstance().saveDocument(document)
        } else {
            VfsUtil.saveText(localeFile, updatedText)
        }
        return true
    }

    internal companion object {
        internal fun mergeInitialLanguageSettings(
            existingSettings: LocalizePipeSettings,
            localeTag: String,
            initialSettings: LanguageSettings,
        ): LocalizePipeSettings {
            val updatedLanguages = existingSettings.languages.toMutableMap()
            val existing = updatedLanguages[localeTag]
            val initialInstructions = initialSettings.instructions?.trim()?.takeIf { it.isNotEmpty() }
            updatedLanguages[localeTag] = if (existing != null) {
                existing.copy(
                    translationLocaleTag = initialSettings.translationLocaleTag ?: existing.translationLocaleTag,
                    instructions = if (initialInstructions != null) initialInstructions else existing.instructions,
                    instructionsProvenance = if (initialInstructions != null) {
                        initialSettings.instructionsProvenance
                    } else {
                        existing.instructionsProvenance
                    },
                    instructionMode = if (initialInstructions != null) initialSettings.instructionMode else existing.instructionMode,
                    disabled = initialSettings.disabled || existing.disabled,
                )
            } else if (initialInstructions == null) {
                initialSettings.copy(instructions = null, instructionsProvenance = null)
            } else {
                initialSettings.copy(instructions = initialInstructions)
            }
            return LocalizePipeSettings(languages = updatedLanguages)
        }

        internal fun normalizeForWrite(translatedText: String, kind: ResourceKind): String {
            val xmlUnescaped = StringUtil.unescapeXmlEntities(translatedText).trimEnd('\r', '\n')
            val xmlSanitized = normalizeProblematicWhitespace(stripInvalidXmlChars(xmlUnescaped))
            return when (kind) {
                ResourceKind.ANDROID_RES -> normalizeAndroidString(xmlSanitized)
                ResourceKind.COMPOSE_RESOURCES -> xmlSanitized
            }
        }

        // Normalizes to safe Android resources string escapes so aapt2 parsing remains valid.
        private fun normalizeAndroidString(input: String): String {
            if (input.isEmpty()) {
                return input
            }

            val withNewlineEscapes = input.replace("\r\n", "\\n").replace("\n", "\\n")

            val sanitizedEscapes = StringBuilder(withNewlineEscapes.length + 8)
            var index = 0
            while (index < withNewlineEscapes.length) {
                val ch = withNewlineEscapes[index]
                if (ch == '\\') {
                    if (index == withNewlineEscapes.lastIndex) {
                        sanitizedEscapes.append("\\\\")
                        index++
                        continue
                    }
                    val next = withNewlineEscapes[index + 1]
                    val keepAsEscape = when (next) {
                        'n', 't', 'r', '\'', '"', '@', '?', '\\' -> true
                        'u' -> index + 5 < withNewlineEscapes.length && withNewlineEscapes.substring(index + 2, index + 6).all { it.isHexDigit() }
                        else -> false
                    }
                    if (keepAsEscape) {
                        sanitizedEscapes.append('\\').append(next)
                        index += 2
                        continue
                    }
                    sanitizedEscapes.append("\\\\")
                    index++
                    continue
                }
                sanitizedEscapes.append(ch)
                index++
            }

            val escapedApostrophes = StringBuilder(sanitizedEscapes.length + 4)
            for (i in sanitizedEscapes.indices) {
                val current = sanitizedEscapes[i]
                if (current == '\'' && (i == 0 || sanitizedEscapes[i - 1] != '\\')) {
                    escapedApostrophes.append('\\')
                }
                escapedApostrophes.append(current)
            }

            return when {
                escapedApostrophes.isEmpty() -> ""
                escapedApostrophes[0] == '@' || escapedApostrophes[0] == '?' -> "\\$escapedApostrophes"
                else -> escapedApostrophes.toString()
            }
        }

        private fun Char.isHexDigit(): Boolean {
            return this in '0'..'9' || this in 'a'..'f' || this in 'A'..'F'
        }

        internal fun upsertStringText(
            currentText: String,
            key: String,
            translatedText: String,
        ): String {
            val escapedKey = StringUtil.escapeXmlEntities(key)
            val escapedValue = escapeXmlTextNode(translatedText)
            val existingTagPattern = Regex(
                pattern = """<string(\s+[^>]*?\bname\s*=\s*"${Regex.escape(escapedKey)}"[^>]*)>.*?</string>""",
                options = setOf(RegexOption.DOT_MATCHES_ALL),
            )

            val existingTagMatch = existingTagPattern.find(currentText)
            if (existingTagMatch != null) {
                val replacement = "<string${existingTagMatch.groupValues[1]}>$escapedValue</string>"
                return currentText.replaceRange(existingTagMatch.range, replacement)
            }

            val closingTagIndex = currentText.lastIndexOf("</resources>")
            val insert = "    <string name=\"$escapedKey\">$escapedValue</string>\n"

            return if (closingTagIndex >= 0) {
                val prefix = currentText.substring(0, closingTagIndex)
                buildString {
                    append(prefix)
                    if (!prefix.endsWith('\n')) {
                        append('\n')
                    }
                    append(insert)
                    append(currentText.substring(closingTagIndex))
                }
            } else {
                "<resources>\n$insert</resources>\n"
            }
        }

        internal fun removeStringText(currentText: String, key: String): Pair<String, Boolean> {
            val escapedKey = StringUtil.escapeXmlEntities(key)
            val existingTagPattern = Regex(
                pattern = """<string(\s+[^>]*?\bname\s*=\s*"${Regex.escape(escapedKey)}"[^>]*)>.*?</string>\s*\r?\n?""",
                options = setOf(RegexOption.DOT_MATCHES_ALL),
            )
            val existingTagMatch = existingTagPattern.find(currentText) ?: return currentText to false
            return currentText.removeRange(existingTagMatch.range) to true
        }

        // In XML text nodes we only need to escape &, <, and >.
        // Keep quotes/apostrophes literal to avoid noisy entities in generated resources.
        private fun escapeXmlTextNode(value: String): String {
            if (value.isEmpty()) {
                return value
            }
            val out = StringBuilder(value.length + 8)
            for (ch in value) {
                when (ch) {
                    '&' -> out.append("&amp;")
                    '<' -> out.append("&lt;")
                    '>' -> out.append("&gt;")
                    else -> out.append(ch)
                }
            }
            return out.toString()
        }

        private fun stripInvalidXmlChars(value: String): String {
            if (value.isEmpty()) {
                return value
            }
            val out = StringBuilder(value.length)
            var index = 0
            while (index < value.length) {
                val codePoint = Character.codePointAt(value, index)
                val isAllowed = codePoint == 0x9 ||
                        codePoint == 0xA ||
                        codePoint == 0xD ||
                        codePoint in 0x20..0xD7FF ||
                        codePoint in 0xE000..0xFFFD ||
                        codePoint in 0x10000..0x10FFFF
                if (isAllowed) {
                    out.appendCodePoint(codePoint)
                }
                index += Character.charCount(codePoint)
            }
            return out.toString()
        }

        private fun normalizeProblematicWhitespace(value: String): String {
            if (value.isEmpty()) {
                return value
            }
            val out = StringBuilder(value.length)
            var index = 0
            while (index < value.length) {
                val codePoint = Character.codePointAt(value, index)
                when (codePoint) {
                    0x00A0, // NO-BREAK SPACE
                    0x202F, // NARROW NO-BREAK SPACE
                    0x2007, // FIGURE SPACE
                    -> out.append(' ')
                    0x2060, // WORD JOINER
                    0xFEFF, // ZERO WIDTH NO-BREAK SPACE / BOM
                    -> Unit
                    else -> out.appendCodePoint(codePoint)
                }
                index += Character.charCount(codePoint)
            }
            return out.toString()
        }
    }
}

data class ApplyResult(
    val appliedCount: Int,
    val errors: List<String>,
)

data class AddLanguageResult(
    val createdCount: Int,
    val skippedCount: Int,
    val errors: List<String>,
)

private val LOG = Logger.getInstance(TranslationApplier::class.java)
