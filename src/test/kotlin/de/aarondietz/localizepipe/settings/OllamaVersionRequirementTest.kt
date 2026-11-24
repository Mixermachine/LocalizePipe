package de.aarondietz.localizepipe.settings

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The version floor is enforced, so its comparison has to be right: a lexicographic compare calls
 * 0.4.10 newer than 0.40.7, which is exactly backwards.
 */
class OllamaVersionRequirementTest {

    @Test
    fun theFloorItselfIsSupported() {
        assertTrue(OllamaVersionRequirement.isSupported("0.35.0"))
        assertTrue(OllamaVersionRequirement.isSupported("0.35"))
    }

    @Test
    fun anythingBelowTheFloorIsRefused() {
        assertFalse(OllamaVersionRequirement.isSupported("0.34.9"))
        assertFalse(OllamaVersionRequirement.isSupported("0.34.3"))
        assertFalse(OllamaVersionRequirement.isSupported("0.30.8"))
    }

    @Test
    fun newerVersionsAreAcceptedEvenWhenTheSegmentsAreLonger() {
        assertTrue(OllamaVersionRequirement.isSupported("0.40.7"))
        assertTrue(OllamaVersionRequirement.isSupported("1.0.0"))
        // 0.4.10 is OLDER than 0.35.0, and a string compare would say the opposite.
        assertFalse(OllamaVersionRequirement.isSupported("0.4.10"))
    }

    @Test
    fun aPrefixOrASuffixDoesNotChangeTheAnswer() {
        assertTrue(OllamaVersionRequirement.isSupported("v0.40.7"))
        assertTrue(OllamaVersionRequirement.isSupported("0.40.7-rc1"))
        assertTrue(OllamaVersionRequirement.isSupported("0.35.0+build.7"))
        // A release candidate of the floor is not the floor: the fix ships in the release.
        assertFalse(OllamaVersionRequirement.isSupported("0.35.0-rc1"))
        assertTrue("a suffix above the floor is irrelevant", OllamaVersionRequirement.isSupported("0.40.7-rc1"))
    }

    @Test
    fun anUnreadableVersionIsNotTreatedAsSupported() {
        assertFalse(OllamaVersionRequirement.isSupported(null))
        assertFalse(OllamaVersionRequirement.isSupported(""))
        assertFalse(OllamaVersionRequirement.isSupported("not-a-version"))
    }
}
