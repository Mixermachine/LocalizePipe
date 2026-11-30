package de.aarondietz.localizepipe.translation.service

import de.aarondietz.localizepipe.generated.SteeringGenerated
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * D18: the instruction actually sent to the model. Before this, a project without a hand-written
 * instruction sent nothing, while the routing tables justified their model choices with scores
 * measured under the measured directive.
 */
class SteeringInjectionTest {

    // resolveInstructions takes the language settings as a parameter and never touches the
    // service's own settings, so a default instance is enough to reach it.
    private val service: LocalAiTranslationService by lazy {
        LocalAiTranslationService(TranslationSettingsService(), sourceLocaleTagProvider = { "en" })
    }

    @Test
    fun aProjectWithoutAnInstructionGetsTheMeasuredDirective() {
        val tag = "be"
        val measured = SteeringGenerated.directive(tag)
        assertNotNull("fixture assumption: 'be' must have a measured directive", measured)
        val resolved = service.resolveInstructions(null, tag, tag)
        assertEquals(measured, resolved)
    }

    @Test
    fun anExplicitProjectInstructionWins() {
        val custom = LanguageSettings(instructions = "Use our brand voice.", instructionsProvenance = "CUSTOM")
        assertEquals("Use our brand voice.", service.resolveInstructions(custom, "be", "be"))
    }

    @Test
    fun aBlankProjectInstructionIsTreatedAsAbsent() {
        val blank = LanguageSettings(instructions = "   ", instructionsProvenance = "CUSTOM")
        assertEquals(SteeringGenerated.directive("be"), service.resolveInstructions(blank, "be", "be"))
    }

    @Test
    fun aLanguageWithNoMeasuredDirectiveGetsNone() {
        // 112 of 231 languages have no directive; the service must not invent one.
        val uncovered = (1..231).map { "zz$it" }.firstOrNull { SteeringGenerated.directive(it) == null } ?: "zz-none"
        assertNull(service.resolveInstructions(null, uncovered, uncovered))
    }

    @Test
    fun everyMeasuredDirectiveIsReachableThroughTheFallback() {
        // The regression this guards: directives existed in the table but were unreachable from
        // the translation path, so 0 of them were ever sent automatically.
        var reached = 0
        for ((tag, directive) in SteeringGenerated.directives) {
            val resolved = service.resolveInstructions(null, tag, tag)
            assertEquals("directive for '$tag' must be reachable", directive, resolved)
            reached++
        }
        assertEquals(SteeringGenerated.count, reached)
    }
}
