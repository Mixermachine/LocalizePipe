package de.aarondietz.localizepipe.generated

import de.aarondietz.localizepipe.model.SeverityEvaluator
import de.aarondietz.localizepipe.model.SeverityState
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.translation.InstalledModels
import de.aarondietz.localizepipe.translation.ModelRouting
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.file.Files
import java.nio.file.Path

/**
 * One line per language and mode: which family routing would call, and what severity says about it.
 *
 * The family list and the tie-break are both derived now, so a catalog refresh or a comparator
 * change could move a winner without any single assertion noticing. This is the tripwire: the file
 * is checked in, and a change fails the build until someone accepts it and says why.
 *
 * Regenerating is deliberate: delete the resource, run the test, and copy the generated file it
 * points at — then read the diff before committing it.
 */
class RoutingSnapshotTest {

    private val snapshotResource = Path.of("src", "test", "resources", "routing-snapshot.txt")
    private val generated = Path.of("build", "tmp", "routing-snapshot.generated.txt")

    @Test
    fun everyLanguageAndModeStillResolveTheSameWay() {
        val text = buildString {
            for (language in LanguageRoutingGenerated.all.sortedBy { it.tag }) {
                for (mode in listOf(RoutingMode.SMALL_HYBRID, RoutingMode.EXTENDED_HYBRID)) {
                    val decision = ModelRouting.effectiveModel(mode, language.tag, "translategemma-12b")
                    val family = when (decision) {
                        is ModelRouting.Decision.Resolved -> decision.family.familyId
                        else -> "-"
                    }
                    val tier = when (decision) {
                        is ModelRouting.Decision.Resolved -> decision.tier
                        else -> "-"
                    }
                    val severity = SeverityEvaluator.evaluateForMode(
                        mode = mode,
                        localeTag = language.tag,
                        selectedFamilyId = "translategemma-12b",
                        installed = InstalledModels.Unknown,
                        sourceLocaleTag = "en",
                    )
                    val state = severity?.state?.name ?: "-"
                    append(language.tag).append('|').append(mode.name).append('|')
                    append(family).append('|').append(tier).append('|').append(state).append('\n')
                }
            }
        }
        Files.createDirectories(generated.parent)
        Files.writeString(generated, text)

        if (!Files.exists(snapshotResource)) {
            throw AssertionError(
                "No routing snapshot yet. Review ${generated.toAbsolutePath()} and copy it to " +
                    snapshotResource.toAbsolutePath(),
            )
        }

        val expected = Files.readString(snapshotResource)
        val expectedLines = expected.lines().filter { it.isNotEmpty() }
        val actualLines = text.lines().filter { it.isNotEmpty() }
        assertEquals("routing snapshot line count", expectedLines.size, actualLines.size)

        val moved = expectedLines.zip(actualLines).withIndex().filter { (_, pair) -> pair.first != pair.second }
        assertTrue(
            "routing changed for ${moved.size} language/mode lines:\n" +
                moved.take(10).joinToString("\n") { (index, pair) ->
                    "  line ${index + 1}: was [${pair.first}] now [${pair.second}]"
                },
            moved.isEmpty(),
        )
    }

    @Test
    fun theSnapshotCoversEveryLanguageAndBothHybrids() {
        val languages = LanguageRoutingGenerated.all.size
        val text = Files.readString(snapshotResource)
        val lines = text.lines().filter { it.isNotEmpty() }
        assertEquals("two hybrid lines per language", languages * 2, lines.size)
        assertTrue(lines.all { it.contains("SMALL_HYBRID") || it.contains("EXTENDED_HYBRID") })
        // A snapshot where everything is "not measured" would pass without pinning anything.
        assertTrue(
            "the snapshot must contain resolved decisions",
            lines.count { !it.split('|')[2].equals("-") } > languages,
        )
    }

    @Suppress("unused")
    private fun states(): List<String> = SeverityState.entries.map { it.name }
}
