package de.aarondietz.localizepipe.translation.service

import de.aarondietz.localizepipe.generated.SteeringGenerated
import de.aarondietz.localizepipe.scan.InstructionMode
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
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
    fun explicitInstructionsDefaultToLegacyOverwrite() {
        val custom = LanguageSettings(instructions = "Use our brand voice.")
        assertEquals(InstructionMode.OVERWRITE, custom.instructionMode)
        val measured = SteeringGenerated.directive("be")!!
        assertNotEquals(measured, service.resolveInstructions(custom, "be", "be"))
    }

    @Test
    fun appendModeAddsCustomInstructionsAfterMeasuredDirective() {
        val measured = SteeringGenerated.directive("be")!!
        val custom = LanguageSettings(
            instructions = "Use our brand voice.",
            instructionsProvenance = "CUSTOM",
            instructionMode = InstructionMode.APPEND,
        )
        assertEquals("$measured\nUse our brand voice.", service.resolveInstructions(custom, "be", "be"))
    }

    @Test
    fun appendModeUsesTheResolvedPerModelDirective() {
        val measuredForFamily = SteeringGenerated.directive("be", "translategemma-12b")
            ?: SteeringGenerated.directive("be")
        assertNotNull(measuredForFamily)
        val custom = LanguageSettings(instructions = "Keep file names.", instructionMode = InstructionMode.APPEND)
        assertEquals(
            "$measuredForFamily\nKeep file names.",
            service.resolveInstructions(custom, "be", "be", "translategemma-12b"),
        )
    }

    @Test
    fun appendModeWithoutAMeasuredDirectiveReturnsJustTheCustomText() {
        val uncovered = (1..231).map { "zz$it" }.firstOrNull { SteeringGenerated.directive(it) == null } ?: "zz-none"
        val custom = LanguageSettings(instructions = "Use our brand voice.", instructionMode = InstructionMode.APPEND)
        assertEquals("Use our brand voice.", service.resolveInstructions(custom, uncovered, uncovered))
    }

    @Test
    fun overwriteModeReplacesTheMeasuredDirectiveForEveryFamily() {
        val measured = SteeringGenerated.directive("be")!!
        val custom = LanguageSettings(instructions = "Use our brand voice.", instructionMode = InstructionMode.OVERWRITE)
        assertNotEquals(measured, service.resolveInstructions(custom, "be", "be", "translategemma-12b"))
        assertEquals("Use our brand voice.", service.resolveInstructions(custom, "be", "be", "translategemma-12b"))
    }

    @Test
    fun aBlankProjectInstructionIsTreatedAsAbsentInBothModes() {
        for (mode in InstructionMode.values()) {
            val blank = LanguageSettings(instructions = "   ", instructionsProvenance = "CUSTOM", instructionMode = mode)
            assertEquals(SteeringGenerated.directive("be"), service.resolveInstructions(blank, "be", "be"))
        }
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

    @Test
    fun aPerModelDirectiveIsUsedForItsOwnModelOnly() {
        // A directive is a property of one (model, language) pair, so the accessor must answer per pair and fall
        // back to the language-level text. The data is deliberately empty right now: the one accepted per-model
        // text is held in eval/steering/shipping_hold.json and is NOT released, so this test asserts the contract
        // on whatever data exists rather than assuming a particular entry is live.
        for ((tag, familyId, text) in SteeringGenerated.familyDirectives) {
            assertEquals(text, service.resolveInstructions(null, tag, tag, familyId))
            assertEquals(text, SteeringGenerated.directive(tag, familyId))
        }
        if (SteeringGenerated.familyDirectives.isEmpty()) {
            // With no released per-model text, every model must receive exactly the language-level directive:
            // a held text that leaked into production would fail here.
            for ((tag, directive) in SteeringGenerated.directives) {
                for (familyId in listOf("index-translate-9b", "translategemma-12b", "translategemma-27b")) {
                    assertEquals("held per-model text must not be live for $tag/$familyId", directive, SteeringGenerated.directive(tag, familyId))
                }
            }
        }
    }

    @Test
    fun aFamilyTextIsNeverReturnedForAnotherFamily() {
        // The guard, stated positively: every per-model entry answers for its own pair and for nothing else, and
        // every other family gets the same answer the language-level path gives.
        for ((tag, familyId, text) in SteeringGenerated.familyDirectives) {
            assertEquals(text, SteeringGenerated.directive(tag, familyId))
            for (other in listOf("translategemma-12b", "translategemma-27b", "index-translate-35b", "index-translate-9b")) {
                if (other == familyId) continue
                assertEquals(
                    "$tag/$other must not receive the $familyId text",
                    SteeringGenerated.directive(tag),
                    SteeringGenerated.directive(tag, other),
                )
            }
        }
    }
}
