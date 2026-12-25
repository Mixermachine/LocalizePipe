package de.aarondietz.localizepipe.apply

import org.junit.Assert.*
import org.junit.Test

class StringsXmlSourceOrderTest {
    @Test
    fun extractsTopLevelNamedStringOrderAndAttributes() {
        val xml = """<?xml version="1.0" encoding="utf-8"?>
<resources xmlns:tools="http://schemas.android.com/tools">
    <!-- order comment -->
    <string name="title" translatable="false">Title</string>
    <plurals name="items"><item quantity="one">One</item></plurals>
    <string name='greeting'>&amp; Hello</string>
    <string name=" spaced ">Spaced</string>
    <string name="">Blank key</string>
    <string>No key</string>
</resources>
"""
        val result = StringsXmlSourceOrder.extractSourceOrder(xml)
        assertTrue("expected success, got $result", result is SourceOrderExtraction.Success)
        assertEquals(listOf("title", "greeting", "spaced"), (result as SourceOrderExtraction.Success).keys)
    }

    @Test
    fun reportsMissingEmptyMalformedDoctypeAndDuplicateSources() {
        assertTrue(StringsXmlSourceOrder.extractSourceOrder(null) is SourceOrderExtraction.Missing)
        assertTrue(StringsXmlSourceOrder.extractSourceOrder("\uFEFF   ") is SourceOrderExtraction.Empty)
        assertTrue(StringsXmlSourceOrder.extractSourceOrder("<resources/>") is SourceOrderExtraction.Empty)
        val malformed = StringsXmlSourceOrder.extractSourceOrder("<resources><string name=\"a\">A</string>")
        assertTrue(malformed is SourceOrderExtraction.Failed)
        assertEquals(SourceOrderFailureKind.MALFORMED, (malformed as SourceOrderExtraction.Failed).kind)

        val doctype = StringsXmlSourceOrder.extractSourceOrder(
            "<!DOCTYPE resources [<!ENTITY x \"y\">]><resources><string name=\"a\">A</string></resources>",
        )
        assertTrue(doctype is SourceOrderExtraction.Failed)
        assertEquals(SourceOrderFailureKind.DOCTYPE, (doctype as SourceOrderExtraction.Failed).kind)

        val duplicate = StringsXmlSourceOrder.extractSourceOrder(
            "<resources><string name=\"a\">A</string><string name=\"a\">A2</string><string name=\"b\">B</string><string name=\"b\">B2</string></resources>",
        )
        assertTrue(duplicate is SourceOrderExtraction.Failed)
        val failed = duplicate as SourceOrderExtraction.Failed
        assertEquals(SourceOrderFailureKind.DUPLICATE_SOURCE, failed.kind)
        assertEquals(listOf("a", "b"), failed.duplicates)
    }

    @Test
    fun reordersWhilePreservingDeclarationsAttributesFormattingCommentsInlineMarkupAndEntities() {
        val input = "\uFEFF<?xml version=\"1.0\" encoding=\"utf-8\"?>\n" +
            "<resources xmlns:tools=\"http://schemas.android.com/tools\" tools:ignore=\"MissingTranslation\">\n" +
            "    <!-- about b -->\n" +
            "    <string name=\"b\" formatted=\"false\">B &amp; old</string>\n" +
            "    <plurals name=\"items\">\n" +
            "        <item quantity=\"one\">1</item>\n" +
            "    </plurals>\n" +
            "    <string name=\"a\"><b>Bold</b> <![CDATA[raw <tag>]]></string>\n" +
            "    <!-- extra comment -->\n" +
            "    <string name=\"extra\">Extra</string>\n" +
            "    <string name=\"c\" translatable=\"false\">C</string>\n" +
            "</resources>\n"

        val result = StringsXmlSourceOrder.reorderStringsXml(input, listOf("a", "b", "c", "missing"))
        assertNull(result.error)
        assertTrue(result.changed)
        val out = result.text
        assertTrue("BOM must be preserved", out.startsWith("\uFEFF<?xml version=\"1.0\""))
        assertTrue(out.contains("xmlns:tools=\"http://schemas.android.com/tools\""))
        assertTrue(out.contains("tools:ignore=\"MissingTranslation\""))
        assertTrue(out.contains("formatted=\"false\""))
        assertTrue(out.contains("translatable=\"false\""))
        assertTrue(out.contains("B &amp; old"))
        assertTrue(out.contains("<b>Bold</b> <![CDATA[raw <tag>]]>"))
        assertTrue(out.indexOf("name=\"a\"") < out.indexOf("<plurals"))
        assertTrue(out.indexOf("<plurals") < out.indexOf("<!-- about b -->"))
        assertTrue(out.indexOf("<!-- about b -->") < out.indexOf("name=\"b\""))
        assertTrue(out.indexOf("name=\"b\"") < out.indexOf("name=\"c\""))
        assertTrue(out.indexOf("name=\"c\"") < out.indexOf("<!-- extra comment -->"))
        assertTrue(out.indexOf("<!-- extra comment -->") < out.indexOf("name=\"extra\""))
    }

    @Test
    fun keepsExtrasAndLocalizedDuplicatesInRelativeOrder() {
        val input = "<resources>\n    <string name=\"b\">B1</string>\n    <string name=\"a\">A</string>\n" +
            "    <string name=\"b\">B2</string>\n    <string name=\"z\">Z1</string>\n    <string name=\"z\">Z2</string>\n</resources>\n"
        val result = StringsXmlSourceOrder.reorderStringsXml(input, listOf("a", "b"))
        assertNull(result.error)
        val out = result.text
        assertTrue(out.indexOf(">A<") < out.indexOf(">B1<"))
        assertTrue(out.indexOf(">B1<") < out.indexOf(">B2<"))
        assertTrue(out.indexOf(">B2<") < out.indexOf(">Z1<"))
        assertTrue(out.indexOf(">Z1<") < out.indexOf(">Z2<"))
    }

    @Test
    fun handlesSelfClosingSingleQuotedEntityNamesBlankNamesAndBoundaries() {
        val input = "<?xml version=\"1.0\"?>\n<resources>\n" +
            "  <string name='b'>B</string>\n" +
            "  <string>anonymous</string>\n" +
            "  <string name=\"a&amp;b\"/>\n" +
            "</resources>\n"
        val result = StringsXmlSourceOrder.reorderStringsXml(input, listOf("a&b", "b"))
        assertNull(result.error)
        val out = result.text
        assertTrue(out.startsWith("<?xml version=\"1.0\"?>\n<resources>"))
        assertTrue(out.indexOf("name=\"a&amp;b\"/>") < out.indexOf("<string>anonymous</string>"))
        assertTrue(out.indexOf("<string>anonymous</string>") < out.indexOf("name='b'"))
    }

    @Test
    fun alreadyOrderedDocumentIsUnchangedAndReorderingIsIdempotent() {
        val input = "<resources>\n    <string name=\"a\">A</string>\n    <!-- b comment -->\n    <string name=\"b\">B</string>\n</resources>\n"
        val unchanged = StringsXmlSourceOrder.reorderStringsXml(input, listOf("a", "b"))
        assertNull(unchanged.error)
        assertFalse(unchanged.changed)
        assertEquals(input, unchanged.text)

        val unordered = "<resources>\n    <string name=\"b\">B</string>\n    <string name=\"a\">A</string>\n</resources>\n"
        val once = StringsXmlSourceOrder.reorderStringsXml(unordered, listOf("a", "b"))
        assertNull(once.error)
        val twice = StringsXmlSourceOrder.reorderStringsXml(once.text, listOf("a", "b"))
        assertNull(twice.error)
        assertFalse(twice.changed)
        assertEquals(once.text, twice.text)
    }

    @Test
    fun rejectsMalformedDoctypeWrongRootAndNonWhitespaceRootTextWithInputUnchanged() {
        val cases = listOf(
            "<resources><string name=\"a\">A</string>",
            "<!DOCTYPE resources><resources><string name=\"a\">A</string></resources>",
            "<foo><string name=\"a\">A</string></foo>",
            "<resources>junk<string name=\"a\">A</string></resources>",
            "<resources><![CDATA[junk]]><string name=\"a\">A</string></resources>",
            "",
        )
        for (input in cases) {
            val result = StringsXmlSourceOrder.reorderStringsXml(input, listOf("a"))
            assertNotNull("expected error for: $input", result.error)
            assertFalse("must not change rejected input: $input", result.changed)
            assertEquals(input, result.text)
        }
    }
}
