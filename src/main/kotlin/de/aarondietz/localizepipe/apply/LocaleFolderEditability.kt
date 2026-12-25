package de.aarondietz.localizepipe.apply

import de.aarondietz.localizepipe.model.LocaleIssueCode
import de.aarondietz.localizepipe.model.PlatformLocalePolicyClass
import de.aarondietz.localizepipe.model.PlatformLocaleRegistry
import de.aarondietz.localizepipe.model.ResolvedLocaleFolder
import de.aarondietz.localizepipe.model.ResourceKind

data class LocaleFolderEditabilityRefusal(
    val code: LocaleIssueCode?,
    val message: String,
)

/**
 * Single folder-editability predicate shared by TranslationApplier and SourceOrderSyncManager.
 * It intentionally mirrors the applier's existing code-only blocking set (not issue severity):
 * runtime/Play warnings and syntax-valid UNKNOWN_PROFILE folders stay editable, malformed/
 * unsupported/conflicting/unbound folders do not.
 */
object LocaleFolderEditability {
    val applierBlockingIssueCodes: Set<LocaleIssueCode> = setOf(
        LocaleIssueCode.SYNTAX_INVALID,
        LocaleIssueCode.UNKNOWN_TAG,
        LocaleIssueCode.UNBOUND_FOLDER,
        LocaleIssueCode.CONFLICT,
        LocaleIssueCode.BINDING_INVALID,
        LocaleIssueCode.STALE_BINDING,
    )

    fun refusal(
        resolution: ResolvedLocaleFolder,
        folderName: String,
        kind: ResourceKind,
        profileId: String?,
        expectedIdentity: String?,
        siblings: List<Pair<String, ResolvedLocaleFolder>> = emptyList(),
        duplicateConflictFolders: Set<String> = emptySet(),
    ): LocaleFolderEditabilityRefusal? {
        if (folderName in duplicateConflictFolders) {
            return LocaleFolderEditabilityRefusal(
                LocaleIssueCode.CONFLICT,
                "CONFLICT: folder '$folderName' is part of a duplicate locale folder conflict; resolve it before editing translations.",
            )
        }
        if (profileId == null) {
            if (!resolution.parsedSyntaxValid) {
                return LocaleFolderEditabilityRefusal(
                    LocaleIssueCode.UNKNOWN_PROFILE,
                    "UNKNOWN_PROFILE: cannot establish valid syntax for existing folder '$folderName'; refusing write.",
                )
            }
            val bindingConflict = resolution.issues.firstOrNull {
                it.code in setOf(LocaleIssueCode.BINDING_INVALID, LocaleIssueCode.CONFLICT, LocaleIssueCode.UNBOUND_FOLDER)
            }
            if (bindingConflict != null) {
                return LocaleFolderEditabilityRefusal(
                    bindingConflict.code,
                    "${bindingConflict.code.name}: binding/identity conflict for folder '$folderName' under unknown profile: ${bindingConflict.message}; refusing write.",
                )
            }
            val resolvedTag = resolution.resolvedInternalTag
                ?: return LocaleFolderEditabilityRefusal(
                    LocaleIssueCode.UNKNOWN_PROFILE,
                    "UNKNOWN_PROFILE: cannot establish existing identity for folder '$folderName'; refusing write.",
                )
            if (expectedIdentity != null && !resolvedTag.equals(expectedIdentity, ignoreCase = true)) {
                return LocaleFolderEditabilityRefusal(
                    null,
                    "IDENTITY_MISMATCH: folder '$folderName' resolves to '$resolvedTag' under unknown profile, but row preserved identity is '$expectedIdentity'; refusing write.",
                )
            }
            val binding = resolution.binding
            if (binding != null) {
                if (!PlatformLocaleRegistry.unknownProfileBindingPlatformMatches(
                        resolution.parsedBcp47Tag, binding.platformTag, kind,
                    )
                ) {
                    return LocaleFolderEditabilityRefusal(
                        null,
                        "IDENTITY_MISMATCH: folder '$folderName' binding platform tag '${binding.platformTag}' does not agree with parsed folder tag '${resolution.parsedBcp47Tag}', refusing write.",
                    )
                }
                val targetIdentity = expectedIdentity ?: resolvedTag
                if (!binding.localeTag.equals(targetIdentity, ignoreCase = true)) {
                    return LocaleFolderEditabilityRefusal(
                        null,
                        "IDENTITY_MISMATCH: folder '$folderName' binding references '${binding.localeTag}', expected '$targetIdentity'; refusing write.",
                    )
                }
            }
            val siblingConflict = siblingConflict(folderName, resolution, resolvedTag, siblings)
            if (siblingConflict != null) {
                return LocaleFolderEditabilityRefusal(LocaleIssueCode.CONFLICT, "CONFLICT: $siblingConflict")
            }
            return null
        }

        val blocking = resolution.issues.filter { it.code in applierBlockingIssueCodes }
        val candidate = resolution.candidate
        val approvedLegacySource = resolution.approvedLegacyMapping &&
            candidate?.policy == PlatformLocalePolicyClass.LEGACY_NEEDS_MIGRATION &&
            candidate.qualifier == folderName
        if (blocking.isNotEmpty() || candidate == null || (!resolution.syntaxValid && !approvedLegacySource)) {
            val message = blocking.firstOrNull()?.message
                ?: "Folder '$folderName' is not valid locale syntax for $kind."
            return LocaleFolderEditabilityRefusal(
                blocking.firstOrNull()?.code ?: LocaleIssueCode.SYNTAX_INVALID,
                "Migrate or resolve locale folder '$folderName' before applying translations: $message",
            )
        }
        if (candidate.policy == PlatformLocalePolicyClass.UNSUPPORTED) {
            return LocaleFolderEditabilityRefusal(
                LocaleIssueCode.LEGACY_NEEDS_MIGRATION,
                "Locale folder '$folderName' is unsupported for profile $profileId; migrate it first.",
            )
        }
        val resolvedTag = resolution.resolvedInternalTag
            ?: return LocaleFolderEditabilityRefusal(
                null,
                "IDENTITY_MISMATCH: folder '$folderName' has no established identity for profile $profileId; refusing write.",
            )
        if (expectedIdentity != null && !resolvedTag.equals(expectedIdentity, ignoreCase = true)) {
            return LocaleFolderEditabilityRefusal(
                null,
                "IDENTITY_MISMATCH: folder '$folderName' resolves to '$resolvedTag', but stale row preserved identity is '$expectedIdentity'; rebind or rescan before applying.",
            )
        }
        val binding = resolution.binding
        val targetIdentity = expectedIdentity ?: resolvedTag
        if (binding != null && !binding.localeTag.equals(targetIdentity, ignoreCase = true)) {
            return LocaleFolderEditabilityRefusal(
                null,
                "IDENTITY_MISMATCH: folder '$folderName' binding references '${binding.localeTag}', expected '$targetIdentity'; rebind explicitly before applying.",
            )
        }
        val siblingConflict = siblingConflict(folderName, resolution, resolvedTag, siblings)
        if (siblingConflict != null) {
            return LocaleFolderEditabilityRefusal(LocaleIssueCode.CONFLICT, "CONFLICT: $siblingConflict")
        }
        return null
    }

    fun siblingConflict(
        folderName: String,
        selected: ResolvedLocaleFolder,
        selectedIdentity: String,
        siblings: List<Pair<String, ResolvedLocaleFolder>>,
    ): String? {
        val selectedCanonical = selected.canonicalQualifier
        for ((siblingFolderName, sibling) in siblings) {
            if (siblingFolderName == folderName) continue
            if (sibling.candidate?.policy == PlatformLocalePolicyClass.UNSUPPORTED ||
                (!sibling.syntaxValid && !sibling.approvedLegacyMapping)
            ) continue
            val siblingIdentity = sibling.resolvedInternalTag ?: sibling.parsedBcp47Tag
            if (siblingIdentity != null && siblingIdentity.equals(selectedIdentity, ignoreCase = true)) {
                return "Folder '$folderName' and sibling '$siblingFolderName' both resolve to preserved internal identity '$selectedIdentity'; resolve the duplicate before applying translations."
            }
            if (selectedCanonical != null && sibling.canonicalQualifier != null &&
                selectedCanonical.equals(sibling.canonicalQualifier, ignoreCase = true)
            ) {
                return "Folder '$folderName' and sibling '$siblingFolderName' both map to canonical target '$selectedCanonical'; resolve the duplicate before applying translations."
            }
        }
        return null
    }
}
