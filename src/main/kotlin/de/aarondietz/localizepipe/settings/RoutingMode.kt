package de.aarondietz.localizepipe.settings

import de.aarondietz.localizepipe.generated.ModelCatalogGenerated

/**
 * How a model is chosen per language (D1).
 *
 * `SPECIFIC` honours the one model the user picked. The two hybrids resolve per language from the
 * measured table, within the families the mode is allowed to use.
 */
enum class RoutingMode(
    val label: String,
    val description: String,
) {
    SPECIFIC(
        label = "Specific model only",
        description = "Use the model selected above for every language.",
    ),
    SMALL_HYBRID(
        label = "Small hybrid (recommended)",
        description = "Pick the better of 12B and 9B per language. Never loads a 27B/35B model.",
    ),
    EXTENDED_HYBRID(
        label = "Extended hybrid",
        description = "Hidden until the heavy families are measured; resolves the measured small families only.",
    ),
    ;

    /** Family ids this mode may select, in catalog order. */
    val familyIds: List<String>
        get() = when (this) {
            // A specific model is whatever the user selected; the family set is the whole catalog
            // so a manual choice is never filtered out from under them.
            SPECIFIC -> ModelCatalogGenerated.specificFamilies
            SMALL_HYBRID -> ModelCatalogGenerated.smallHybridFamilies
            EXTENDED_HYBRID -> ModelCatalogGenerated.extendedHybridFamilies
        }

    // Combo boxes render toString(); without this the settings page showed "SMALL_HYBRID" instead of
    // the label the mode is named by everywhere else.
    override fun toString(): String = label

    val isHybrid: Boolean get() = this != SPECIFIC

    /** D3: the hardware promise. Small hybrid must never contain a heavy family. */
    val neverEscalates: Boolean get() = this == SMALL_HYBRID
}
