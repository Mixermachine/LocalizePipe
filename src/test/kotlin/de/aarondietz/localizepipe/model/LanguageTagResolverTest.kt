package de.aarondietz.localizepipe.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Step D-3: one user choice must never render two contradictory rows (review F6/F11).
 */
class LanguageTagResolverTest {

    @Test
    fun legacyPairsCollapseToTheMeasuredRow() {
        assertEquals("he", LanguageTagResolver.canonicalTag("iw"))
        assertEquals("id", LanguageTagResolver.canonicalTag("in"))
        assertEquals("yi", LanguageTagResolver.canonicalTag("ji"))
        // The alias row itself is stored in the dataset, and its display tag is the canonical one.
        assertEquals("he", LanguageTagResolver.displayTag("iw"))
        assertEquals("id", LanguageTagResolver.displayTag("in"))
        assertEquals("yi", LanguageTagResolver.displayTag("ji"))
    }

    @Test
    fun twoSpellingsOfOneLanguageAreNotTwoLanguages() {
        assertTrue(LanguageTagResolver.sameLanguage("he", "iw"))
        assertTrue(LanguageTagResolver.sameLanguage("id", "in"))
        // Android writes underscores; BCP-47 uses hyphens.
        assertTrue(LanguageTagResolver.sameLanguage("zh_CN", "zh-CN"))
        assertFalse(LanguageTagResolver.sameLanguage("he", "id"))
    }

    @Test
    fun scriptQualifiersResolveToTheRowTheDatasetCarries() {
        assertEquals("zh-CN", LanguageTagResolver.canonicalTag("zh-Hans"))
        assertEquals("zh-TW", LanguageTagResolver.canonicalTag("zh-Hant"))
        assertEquals("zh-CN", LanguageTagResolver.canonicalTag("zh_CN"))
    }

    @Test
    fun regionalVariantsFallBackToTheirBaseLanguage() {
        // de-AT is not its own row; it must resolve to `de` rather than to nothing.
        assertEquals("de", LanguageTagResolver.canonicalTag("de-AT"))
        assertEquals("sv", LanguageTagResolver.canonicalTag("sv-SE"))
    }

    @Test
    fun unknownTagsResolveToNullRatherThanGuessing() {
        assertNull(LanguageTagResolver.canonicalTag("xx-YY"))
        assertNull(LanguageTagResolver.canonicalTag(""))
        assertNull(LanguageTagResolver.canonicalTag(null))
        assertFalse(LanguageTagResolver.isKnownTarget("xx-YY"))
    }

    @Test
    fun everyDatasetTagResolvesToItself() {
        // Guards against a resolver rule that accidentally rewrites a measured tag.
        for (tag in listOf("ar", "be", "sd-Arab", "cnr-Latn", "uz-Latn", "zh-TW", "kr", "aa")) {
            assertEquals(tag, LanguageTagResolver.canonicalTag(tag))
        }
    }
}
