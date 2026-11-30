package de.aarondietz.localizepipe.onboarding

import de.aarondietz.localizepipe.LocalizePipeBundle.message
import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.settings.RoutingMode
import kotlin.math.ceil

/**
 * A machine requirement, and the answer to whether this machine meets it.
 *
 * Deliberately free of IntelliJ types: the requirement maths, the advice and the wizard's progress
 * are the parts that must be testable without a platform (D3, Part 8).
 */
enum class Axis { MEMORY, DISK }

sealed interface AxisResult {
    data object Met : AxisResult

    /** [haveGb] and [needGb] are whole gigabytes as the user sees them, not raw bytes. */
    data class Short(val haveGb: Double, val needGb: Double) : AxisResult
}

data class HardwareReport(val memory: AxisResult, val disk: AxisResult) {
    /** The axes that failed. Empty means the machine meets the mode's requirements. */
    val axes: Set<Axis> =
        buildSet {
            if (memory is AxisResult.Short) add(Axis.MEMORY)
            if (disk is AxisResult.Short) add(Axis.DISK)
        }

    fun axis(axis: Axis): AxisResult = when (axis) {
        Axis.MEMORY -> memory
        Axis.DISK -> disk
    }

    val isMet: Boolean get() = axes.isEmpty()
}

/** What a mode needs, in the units the chips print. */
data class Requirements(val memoryGb: Double, val diskGb: Double) {
    /**
     * Compare a measurement against a requirement. A missing measurement (null) is never a
     * failure: detection is advisory (D3 amended 2026-11-20), so an unknown machine is treated as
     * one that might be fine rather than one that certainly is not.
     */
    fun evaluate(memoryAvailableGb: Double?, diskAvailableGb: Double?): HardwareReport =
        HardwareReport(
            memory = if (memoryAvailableGb == null) AxisResult.Met else shortIf(memoryAvailableGb, memoryGb),
            disk = if (diskAvailableGb == null) AxisResult.Met else shortIf(diskAvailableGb, diskGb),
        )

    private fun shortIf(have: Double, need: Double): AxisResult =
        if (have + EPSILON >= need) AxisResult.Met else AxisResult.Short(haveGb = have, needGb = need)

    private companion object {
        /** Free space and RAM are rounded to whole gigabytes, so 15.0 of 15.0 must not read "short". */
        const val EPSILON = 0.0001
    }
}

/**
 * The line the Models page shows when the whole mode does not fit on disk.
 *
 * Advisory, and only about disk: a machine can be short on RAM and still install everything, and the
 * Models page is the one place where the user is committing space. Downloading one model at a time
 * works either way, so this informs a choice instead of gating it (D3 amended 2026-11-20).
 */
fun diskShortNote(report: HardwareReport): String? {
    val short = report.disk as? AxisResult.Short ?: return null
    return message(
        "onboarding.models.diskShort",
        whole(short.needGb),
        whole(short.haveGb),
    )
}

/** Gigabytes as the user sees them: 9.06 is "9", 9.5 is "10" at the rounded chip level. */
private fun whole(gb: Double): String =
    if (gb == kotlin.math.floor(gb)) gb.toLong().toString() else String.format(java.util.Locale.ROOT, "%.1f", gb)

object HardwareRequirements {
    /**
     * Memory is not the sum of the resident models: only ONE model is in VRAM at a time (the batch
     * unloads between families), so the figure is the largest resident footprint plus the OS and
     * the IDE. Measured on the reference machine: 12B resident 7.82 GB, 9B 6.09 GB, 35B spills to
     * CPU. 14 GB and 30 GB are those measurements rounded up, not catalogue arithmetic.
     */
    const val SMALL_HYBRID_MEMORY_GB: Double = 14.0

    const val EXTENDED_HYBRID_MEMORY_GB: Double = 30.0

    /** Headroom kept above a single family's own footprint, for the OS and the IDE. */
    private const val SPECIFIC_MEMORY_HEADROOM_GB: Double = 5.0

    /**
     * Disk IS catalogue arithmetic, on purpose: the requirement has to move when a family's size
     * moves, and a test asserts that the two hybrids' published figures still equal this sum.
     */
    fun forMode(mode: RoutingMode, specificFamilyId: String? = null): Requirements = when (mode) {
        RoutingMode.SMALL_HYBRID -> Requirements(
            memoryGb = SMALL_HYBRID_MEMORY_GB,
            diskGb = totalStorageGb(ModelCatalogGenerated.smallHybridFamilies),
        )

        RoutingMode.EXTENDED_HYBRID -> Requirements(
            memoryGb = EXTENDED_HYBRID_MEMORY_GB,
            diskGb = totalStorageGb(ModelCatalogGenerated.extendedHybridFamilies),
        )

        // A single model is whatever the user picked, so its requirement is that family's own
        // footprint rather than either hybrid's.
        RoutingMode.SPECIFIC -> {
            val family = specificFamilyId?.let { ModelCatalogGenerated.family(it) }
            if (family == null) {
                Requirements(memoryGb = SMALL_HYBRID_MEMORY_GB, diskGb = totalStorageGb(ModelCatalogGenerated.smallHybridFamilies))
            } else {
                Requirements(
                    // Never below the floor the smallest hybrid needs: a 9B-only install must not
                    // claim a smaller machine than one running 9B + 12B alternately.
                    memoryGb = maxOf(
                        ceil(maxOf(family.runtimeGb ?: 0.0, family.storageGb) + SPECIFIC_MEMORY_HEADROOM_GB),
                        SMALL_HYBRID_MEMORY_GB,
                    ),
                    diskGb = ceil(family.storageGb),
                )
            }
        }
    }

    /** Distinct families only: a mode must never count the same model twice. */
    private fun totalStorageGb(familyIds: List<String>): Double =
        ceil(
            familyIds.distinct().sumOf { familyId ->
                // A catalogue id that does not resolve would silently shrink the published
                // requirement, so it is an error rather than a zero.
                requireNotNull(ModelCatalogGenerated.family(familyId)) { "unknown family $familyId" }.storageGb
            },
        )
}
