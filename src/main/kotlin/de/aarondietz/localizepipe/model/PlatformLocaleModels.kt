package de.aarondietz.localizepipe.model

import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.Locale

enum class PlatformLocaleRuntimeStatus {
    VERIFIED_LOADS, VERIFIED_DOES_NOT_LOAD, RUNTIME_UNVERIFIED, NOT_APPLICABLE
}

enum class PlatformLocalePolicyClass {
    CANONICAL, ACCEPTED_ALTERNATE, LEGACY_NEEDS_MIGRATION, UNSUPPORTED
}

enum class PlatformLocalePlayStatus {
    OBSERVED_ACCEPTED, OBSERVED_REJECTED, DOCUMENTED_RULE_ACCEPTED, DOCUMENTED_RULE_REJECTED, UNVERIFIED, NOT_APPLICABLE
}

data class PlatformLocaleProfileRow(
    val id: String,
    val kind: String,
    val label: String,
    val androidApi: Int?,
    val composeVersion: String?,
    val playApplicable: Boolean,
)

data class PlatformLocaleGroupRow(
    val id: String,
    val kind: String,
    val profile: String,
    val platformTag: String,
    val defaultInternalTag: String,
    val canonicalCandidateId: String,
    val internalAliases: String,
    val displayName: String,
)

data class PlatformLocaleTagRow(
    val internalTag: String,
    val datasetAliasOf: String?,
    val displayName: String,
    val platformGroupIds: String,
    val ianaValid: Boolean,
    val ianaDeprecated: String?,
    val ianaPreferredValue: String?,
    val ianaMacrolanguage: String?,
    val ianaSuppressScript: String?,
)

data class PlatformLocaleCandidateRow(
    val internalTag: String,
    val id: String,
    val qualifier: String,
    val kind: String,
    val profile: String,
    val bcp47Tag: String,
    val syntaxValid: Boolean,
    val runtimeStatus: String,
    val policyClass: String,
    val playStatus: String,
    val evidenceRefs: String,
    val reason: String,
) {
    val runtime: PlatformLocaleRuntimeStatus get() = PlatformLocaleRuntimeStatus.valueOf(runtimeStatus)
    val policy: PlatformLocalePolicyClass get() = PlatformLocalePolicyClass.valueOf(policyClass)
    val play: PlatformLocalePlayStatus get() = PlatformLocalePlayStatus.valueOf(playStatus)
    val resourceKind: ResourceKind get() = ResourceKind.valueOf(kind)
}

data class FolderBinding(
    val schemaVersion: Int = 1,
    val id: String,
    val platformTag: String,
    val qualifier: String,
    val localeTag: String,
    val originOperationId: String? = null,
)

enum class LocaleIssueCode {
    LEGACY_NEEDS_MIGRATION,
    SYNTAX_INVALID,
    RUNTIME_MISMATCH,
    PLAY_REJECTED,
    PLAY_UNVERIFIED,
    RUNTIME_UNVERIFIED,
    UNKNOWN_PROFILE,
    UNBOUND_FOLDER,
    CONFLICT,
    STALE_BINDING,
    UNKNOWN_TAG,
    ORPHAN_LOCALE_FOLDER,
    BINDING_INVALID,
}

enum class LocaleIssueSeverity { WARNING, BLOCKING }

data class LocaleIssue(
    val id: String,
    val code: LocaleIssueCode,
    val severity: LocaleIssueSeverity,
    /** Mandatory normalized absolute resource-root path; basename is display metadata only. */
    val resourceRootPath: String,
    val rootRelativePath: String = de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore.rootRelativePath(resourceRootPath),
    /** Explicit profile token; null only means UNKNOWN_PROFILE. */
    val profileId: String? = null,
    val kind: ResourceKind,
    val qualifier: String?,
    val internalLocaleTag: String?,
    val platformTag: String?,
    val canonicalQualifier: String?,
    val message: String,
    val evidenceRefs: List<String> = emptyList(),
    val targetInternalTag: String? = null,
    /** Other folders sharing a conflict group; qualifier always stays the single primary folder. */
    val relatedQualifiers: List<String> = emptyList(),
) {
    val migratable: Boolean
        get() = canonicalQualifier != null &&
            targetInternalTag != null &&
            qualifier != null &&
            qualifier != canonicalQualifier &&
            code in setOf(
                LocaleIssueCode.LEGACY_NEEDS_MIGRATION,
                LocaleIssueCode.SYNTAX_INVALID,
                LocaleIssueCode.RUNTIME_MISMATCH,
                LocaleIssueCode.PLAY_REJECTED,
                LocaleIssueCode.PLAY_UNVERIFIED,
                LocaleIssueCode.RUNTIME_UNVERIFIED,
            )
}

data class ResolvedLocaleFolder(
    val folderName: String,
    val qualifierRaw: String,
    val kind: ResourceKind,
    val profileId: String?,
    val candidate: PlatformLocaleCandidateRow?,
    val platformTag: String?,
    val canonicalQualifier: String?,
    val resolvedInternalTag: String?,
    val binding: FolderBinding?,
    val issues: List<LocaleIssue>,
    val parsedBcp47Tag: String?,
    val parsedSyntaxValid: Boolean = false,
) {
    val policyClass: PlatformLocalePolicyClass? get() = candidate?.policy
    val approvedLegacyMapping: Boolean
        get() = candidate != null && candidate.policy == PlatformLocalePolicyClass.LEGACY_NEEDS_MIGRATION &&
            candidate.qualifier == folderName && issues.none { it.code == LocaleIssueCode.SYNTAX_INVALID }
    val syntaxValid: Boolean get() = candidate?.syntaxValid ?: parsedSyntaxValid
    val acceptedRelease: Boolean
        get() = candidate != null && candidate.qualifier == folderName && profileId != null &&
            PlatformLocaleRegistry.acceptedRelease(candidate, profileId) &&
            issues.none { issue ->
                issue.severity == LocaleIssueSeverity.BLOCKING && issue.code in setOf(
                    LocaleIssueCode.BINDING_INVALID, LocaleIssueCode.CONFLICT,
                    LocaleIssueCode.SYNTAX_INVALID, LocaleIssueCode.UNKNOWN_TAG,
                    LocaleIssueCode.UNBOUND_FOLDER, LocaleIssueCode.STALE_BINDING,
                )
            }
}

data class PlatformLocaleCatalogEntry(
    val defaultInternalTag: String,
    val aliases: List<String>,
    val displayName: String,
    val platformTag: String,
    val canonicalQualifier: String,
    val kind: ResourceKind,
    val profileId: String,
    val groupId: String,
    val candidate: PlatformLocaleCandidateRow?,
) {
    val searchableText: String get() = listOf(defaultInternalTag, platformTag, canonicalQualifier.removePrefix("values-"), displayName) .plus(aliases).joinToString(" ").lowercase(Locale.ROOT)
}

data class LocaleSearchResult(val entry: PlatformLocaleCatalogEntry, val rank: Int)

data class LanguageAddRefusal(
    val code: LocaleIssueCode,
    val message: String,
    val canonicalQualifier: String? = null,
)

object LocaleIssueProjector {
    fun normalizeResourceRootPath(path: String): String = path.replace('\\', '/').trimEnd('/')

    fun profileToken(profileId: String?): String = profileId ?: "UNKNOWN_PROFILE"

    fun issueId(
        code: LocaleIssueCode,
        resourceRootPath: String,
        kind: ResourceKind,
        profileId: String?,
        qualifier: String?,
        internalLocaleTag: String?,
        suffix: String = "",
    ): String = buildString {
        append(normalizeResourceRootPath(resourceRootPath))
        append('|').append(kind.name)
        append('|').append(profileToken(profileId))
        append('|').append(qualifier.orEmpty())
        append('|').append(normalizeTagForId(internalLocaleTag))
        append('|').append(code.name)
        if (suffix.isNotBlank()) append('|').append(suffix)
    }

    private fun normalizeTagForId(tag: String?): String =
        tag?.trim()?.replace('_', '-')?.lowercase(java.util.Locale.ROOT).orEmpty()

    /**
     * Shared issue-to-row projector. Matching uses the mandatory absolute resource root
     * plus kind, profile and preserved internal identity/folder. Basename is never a key.
     */
    private fun issueIdentityBelongsToQualifierOwner(issue: LocaleIssue): Boolean {
        val qualifier = issue.qualifier ?: return true
        val identity = issue.internalLocaleTag ?: return true
        val candidate = PlatformLocaleRegistry.candidateForFolderQualifier(qualifier, issue.kind, issue.profileId) ?: return true
        val aliases = PlatformLocaleRegistry.groupAliases(candidate.internalTag, issue.kind, issue.profileId)
        if (aliases.isEmpty()) return true
        val normalized = identity.trim().replace('_', '-').lowercase(java.util.Locale.ROOT)
        return aliases.any { it.trim().replace('_', '-').lowercase(java.util.Locale.ROOT) == normalized }
    }

    private fun issueIsMalformedOrUnsupported(issue: LocaleIssue): Boolean {
        if (issue.code == LocaleIssueCode.SYNTAX_INVALID || issue.code == LocaleIssueCode.UNKNOWN_TAG) return true
        val qualifier = issue.qualifier ?: return false
        val candidate = PlatformLocaleRegistry.candidateForFolderQualifier(qualifier, issue.kind, issue.profileId) ?: return false
        return candidate.policy == PlatformLocalePolicyClass.UNSUPPORTED ||
            (!candidate.syntaxValid && candidate.policy != PlatformLocalePolicyClass.LEGACY_NEEDS_MIGRATION)
    }

    fun matchesRow(
        issue: LocaleIssue,
        rowResourceRootPath: String,
        rowKind: ResourceKind?,
        rowInternalLocaleTag: String?,
        rowLocaleTag: String?,
        folderQualifier: String? = null,
    ): Boolean {
        val rowRoot = normalizeResourceRootPath(rowResourceRootPath)
        if (rowRoot.isBlank() || rowRoot != normalizeResourceRootPath(issue.resourceRootPath)) return false
        if (rowKind != null && rowKind != issue.kind) return false
        if (folderQualifier != null && issue.qualifier != null && !issue.qualifier.equals(folderQualifier, ignoreCase = true)) return false
        if (issueIsMalformedOrUnsupported(issue)) return false
        if (!issueIdentityBelongsToQualifierOwner(issue)) return false
        val rowIdentities = listOfNotNull(rowInternalLocaleTag, rowLocaleTag)
            .map { it.trim().replace('_', '-').lowercase(java.util.Locale.ROOT) }
            .filter { it.isNotEmpty() }
            .toSet()
        if (rowIdentities.isEmpty()) return false
        val issueIdentities = listOfNotNull(issue.internalLocaleTag, issue.targetInternalTag)
            .filter { it.isNotBlank() }
        if (issueIdentities.isEmpty()) return false
        for (issueIdentity in issueIdentities) {
            val normalizedIssue = issueIdentity.trim().replace('_', '-').lowercase(java.util.Locale.ROOT)
            if (normalizedIssue in rowIdentities) return true
            val aliases = PlatformLocaleRegistry.groupAliases(issueIdentity, issue.kind, issue.profileId)
            if (aliases.any { it.lowercase(java.util.Locale.ROOT) in rowIdentities }) return true
        }
        return false
    }
}

object PlatformLocaleRegistry {
    const val ANDROID_DEFAULT_PROFILE = "ANDROID_API_21"
    const val COMPOSE_DEFAULT_PROFILE = "COMPOSE_1_10"
    const val ANDROID_PROFILES = "ANDROID_API_21,ANDROID_API_36"
    const val COMPOSE_PROFILES = "COMPOSE_1_9,COMPOSE_1_10"

    private val profilesById: Map<String, PlatformLocaleProfileRow> by lazy {
        PlatformLocaleGenerated.profiles.associateBy { it.id }
    }
    private val groupById: Map<String, PlatformLocaleGroupRow> by lazy {
        PlatformLocaleGenerated.groups.associateBy { it.id }
    }
    private val tagByLower: Map<String, PlatformLocaleTagRow> by lazy {
        PlatformLocaleGenerated.tags.associateBy { it.internalTag.lowercase(Locale.ROOT) }
    }
    private val candidateByTagAndKey: Map<Triple<String, String, String>, List<PlatformLocaleCandidateRow>> by lazy {
        PlatformLocaleGenerated.candidates.groupBy {
            Triple(it.internalTag.lowercase(Locale.ROOT), it.kind, it.profile)
        }
    }
    private val candidateById: Map<String, PlatformLocaleCandidateRow> by lazy {
        PlatformLocaleGenerated.candidates.associateBy { it.id }
    }
    private val candidatesByExactQualifier: Map<Triple<String, String, String>, List<PlatformLocaleCandidateRow>> by lazy {
        PlatformLocaleGenerated.candidates.groupBy {
            Triple(it.qualifier, it.kind, it.profile)
        }
    }
    private val groupCandidates: Map<String, List<PlatformLocaleCandidateRow>> by lazy {
        PlatformLocaleGenerated.groups.associate { g ->
            g.id to g.internalAliases.split(',').filter { it.isNotBlank() }
                .flatMap { alias -> candidateByTagAndKey[Triple(alias.lowercase(Locale.ROOT), g.kind, g.profile)].orEmpty() }
        }
    }
    private val groupsByKindAliasLower: Map<Pair<String, String>, List<PlatformLocaleGroupRow>> by lazy {
        val out = mutableMapOf<Pair<String, String>, MutableList<PlatformLocaleGroupRow>>()
        for (g in PlatformLocaleGenerated.groups) {
            val keys = (g.internalAliases.split(',') + g.platformTag)
                .mapNotNull { alias -> normalizeTag(alias)?.lowercase(Locale.ROOT) }
                .toSet()
            for (key in keys) out.getOrPut(g.kind to key) { mutableListOf() }.add(g)
        }
        out
    }

    fun profile(id: String?): PlatformLocaleProfileRow? = id?.let { profilesById[it] }

    fun profilesFor(kind: ResourceKind): List<PlatformLocaleProfileRow> =
        PlatformLocaleGenerated.profiles.filter { it.kind == kind.name }

    fun group(id: String): PlatformLocaleGroupRow? = groupById[id]

    fun tag(internalTag: String?): PlatformLocaleTagRow? {
        val normalized = normalizeTag(internalTag) ?: return null
        return tagByLower[normalized.lowercase(Locale.ROOT)]
    }

    fun canonicalCandidate(internalTag: String?, kind: ResourceKind, profileId: String?): PlatformLocaleCandidateRow? {
        val normalized = normalizeTag(internalTag)?.lowercase(Locale.ROOT) ?: return null
        val profile = profileId ?: return null
        val candidates = candidateByTagAndKey[Triple(normalized, kind.name, profile)].orEmpty()
        return candidates.firstOrNull { it.policy == PlatformLocalePolicyClass.CANONICAL }
    }

    fun candidateForQualifier(qualifier: String, kind: ResourceKind, profileId: String?): PlatformLocaleCandidateRow? {
        val p = profileId ?: return null
        val exact = candidatesByExactQualifier[Triple(qualifier, kind.name, p)].orEmpty()
        // Unsupported construct records can never shadow a supported identity.
        return exact.firstOrNull { it.policy != PlatformLocalePolicyClass.UNSUPPORTED }
            ?: exact.firstOrNull()
    }

    fun groupForTag(internalTag: String?, kind: ResourceKind, profileId: String?): PlatformLocaleGroupRow? {
        val tag = tag(internalTag) ?: return null
        val p = profileId ?: return null
        val groupId = tag.platformGroupIds.split(',').firstOrNull { groupById[it]?.kind == kind.name && groupById[it]?.profile == p }
        return groupId?.let { groupById[it] }
    }

    fun groupAliases(internalTag: String?, kind: ResourceKind, profileId: String?): Set<String> {
        val group = groupForTag(internalTag, kind, profileId) ?: return setOfNotNull(normalizeTag(internalTag))
        return group.internalAliases.split(',').filter { it.isNotBlank() }.map { it.lowercase(Locale.ROOT) }.toSet()
    }

    fun defaultInternalTag(internalTag: String?, kind: ResourceKind, profileId: String?): String? {
        val group = groupForTag(internalTag, kind, profileId)
        return group?.defaultInternalTag ?: normalizeTag(internalTag)
    }

    fun acceptedRelease(candidate: PlatformLocaleCandidateRow, profileId: String): Boolean {
        val profile = profile(profileId) ?: return false
        if (!candidate.syntaxValid) return false
        if (candidate.runtime != PlatformLocaleRuntimeStatus.VERIFIED_LOADS) return false
        if (candidate.policy != PlatformLocalePolicyClass.CANONICAL && candidate.policy != PlatformLocalePolicyClass.ACCEPTED_ALTERNATE) return false
        if (candidate.kind != profile.kind) return false
        return if (profile.playApplicable) {
            candidate.play == PlatformLocalePlayStatus.OBSERVED_ACCEPTED || candidate.play == PlatformLocalePlayStatus.DOCUMENTED_RULE_ACCEPTED
        } else {
            // A Compose profile may only skip Play when applicability is explicitly documented as not applicable.
            candidate.play == PlatformLocalePlayStatus.NOT_APPLICABLE
        }
    }

    fun addRefusal(candidate: PlatformLocaleCandidateRow?, profileId: String?): LanguageAddRefusal? {
        if (profile(profileId) == null) {
            return LanguageAddRefusal(
                LocaleIssueCode.UNKNOWN_PROFILE,
                "The project's ${candidate?.kind ?: "resource"} profile '${profileId ?: "unresolved"}' is unknown or outside the supported range. Check the Android minSdk/Compose version and reopen the project.",
                candidate?.qualifier,
            )
        }
        if (candidate == null) return LanguageAddRefusal(LocaleIssueCode.UNKNOWN_TAG, "This language has no verified platform folder rule for the selected resource type/profile.")
        if (!candidate.syntaxValid) return LanguageAddRefusal(LocaleIssueCode.SYNTAX_INVALID, "Folder syntax is invalid for ${candidate.qualifier}.", candidate.qualifier)
        if (candidate.policy == PlatformLocalePolicyClass.LEGACY_NEEDS_MIGRATION || candidate.policy == PlatformLocalePolicyClass.UNSUPPORTED)
            return LanguageAddRefusal(LocaleIssueCode.LEGACY_NEEDS_MIGRATION, "This language maps to a legacy/unsupported folder; migrate its existing folder instead of creating a new one.", candidate.qualifier)
        if (candidate.runtime == PlatformLocaleRuntimeStatus.VERIFIED_DOES_NOT_LOAD)
            return LanguageAddRefusal(LocaleIssueCode.RUNTIME_MISMATCH, "Android runtime does not load '${candidate.qualifier}' (use '${canonicalQualifierForTag(candidate.internalTag, candidate.resourceKind, profileId)}').", candidate.qualifier)
        if (candidate.runtime == PlatformLocaleRuntimeStatus.RUNTIME_UNVERIFIED || candidate.runtime == PlatformLocaleRuntimeStatus.NOT_APPLICABLE)
            return LanguageAddRefusal(LocaleIssueCode.RUNTIME_UNVERIFIED, "Runtime loading for '${candidate.qualifier}' is not verified for profile ${candidate.profile}.", candidate.qualifier)
        val profile = profile(profileId)!!
        if ((profile.playApplicable && candidate.play == PlatformLocalePlayStatus.OBSERVED_REJECTED) || candidate.play == PlatformLocalePlayStatus.DOCUMENTED_RULE_REJECTED)
            return LanguageAddRefusal(LocaleIssueCode.PLAY_REJECTED, "Google Play rejects '${candidate.qualifier}' (migrate to '${canonicalQualifierForTag(candidate.internalTag, candidate.resourceKind, profileId) ?: "the canonical folder"}').", candidate.qualifier)
        if (profile.playApplicable && candidate.play == PlatformLocalePlayStatus.UNVERIFIED)
            return LanguageAddRefusal(LocaleIssueCode.PLAY_UNVERIFIED, "Play acceptance for '${candidate.qualifier}' is not established; add pinned evidence before creating it.")
        if (!acceptedRelease(candidate, profileId!!))
            return LanguageAddRefusal(LocaleIssueCode.PLAY_UNVERIFIED, "Candidate '${candidate.qualifier}' is not release-accepted for profile $profileId.", candidate.qualifier)
        return null
    }

    fun canonicalQualifierForTag(internalTag: String?, kind: ResourceKind, profileId: String?): String? {
        val c = canonicalCandidate(internalTag, kind, profileId) ?: return null
        return c.qualifier
    }

    fun freshInternalTag(internalTag: String?, kind: ResourceKind, profileId: String?): String? =
        defaultInternalTag(internalTag, kind, profileId)

    private val identityBlockingIssueCodes = setOf(
        LocaleIssueCode.UNBOUND_FOLDER, LocaleIssueCode.CONFLICT,
        LocaleIssueCode.BINDING_INVALID, LocaleIssueCode.SYNTAX_INVALID,
        LocaleIssueCode.UNKNOWN_TAG, LocaleIssueCode.STALE_BINDING,
    )

    /**
     * Established identity gate shared by scanner, dialog variants, marker populate and
     * deletion targets. Malformed/unsupported or identity-blocking folders never expose a
     * guessed identity.
     */
    fun establishedInternalIdentity(resolution: ResolvedLocaleFolder): String? {
        if (resolution.candidate?.policy == PlatformLocalePolicyClass.UNSUPPORTED) return null
        if (!resolution.syntaxValid && !resolution.approvedLegacyMapping) return null
        if (resolution.issues.any { it.severity == LocaleIssueSeverity.BLOCKING && it.code in identityBlockingIssueCodes }) return null
        return resolution.resolvedInternalTag ?: resolution.parsedBcp47Tag ?: resolution.binding?.localeTag
    }

    /**
     * Identity used for duplicate/conflict reporting. Blocking binding/conflict issues do
     * not hide a folder here, so duplicate aggregation can still diagnose both sides.
     */
    fun duplicateReportingIdentity(resolution: ResolvedLocaleFolder): String? {
        if (resolution.candidate?.policy == PlatformLocalePolicyClass.UNSUPPORTED) return null
        if (!resolution.syntaxValid && !resolution.approvedLegacyMapping) return null
        return resolution.resolvedInternalTag ?: resolution.parsedBcp47Tag ?: resolution.binding?.localeTag
    }

    fun duplicateConflictFolderNames(entries: List<Pair<String, ResolvedLocaleFolder>>): Set<String> {
        val out = mutableSetOf<String>()
        val byIdentity = entries.mapNotNull { (folder, resolution) ->
            duplicateReportingIdentity(resolution)?.let { folder to it }
        }.groupBy({ it.second }, { it.first })
        for ((_, folders) in byIdentity) if (folders.size > 1) out += folders
        val byTarget = entries.mapNotNull { (folder, resolution) ->
            val identity = duplicateReportingIdentity(resolution) ?: return@mapNotNull null
            resolution.canonicalQualifier?.let { canonical -> canonical to (folder to identity) }
        }.groupBy({ it.second.first }, { it.first })
        for ((_, folders) in byTarget) if (folders.size > 1) out += folders
        return out
    }

    /**
     * Resolve a folder path/name for one root/kind/profile. This is the single runtime bridge
     * between platform folder qualifiers and preserved internal settings keys.
     */
    fun resolveFolder(
        folderName: String,
        kind: ResourceKind,
        profileId: String?,
        resourceRootPath: String,
        settings: de.aarondietz.localizepipe.scan.LocalizePipeSettings,
    ): ResolvedLocaleFolder {
        val normalizedRoot = LocaleIssueProjector.normalizeResourceRootPath(resourceRootPath)
        val displayRelative = de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore.rootRelativePath(normalizedRoot)
        val qraw = when {
            folderName == "values" || !folderName.startsWith("values-") -> ""
            else -> folderName.removePrefix("values-")
        }
        if (qraw.isEmpty()) {
            return ResolvedLocaleFolder(folderName, qraw, kind, profileId, null, null, null, null, null, emptyList(), null, false)
        }
        val issues = mutableListOf<LocaleIssue>()
        val profile = profileId?.let { profilesById[it] }
        if (profile == null || profile.kind != kind.name) {
            val parsedInfo = parseFolderQualifier(qraw)
            val parsedTag = parsedInfo?.bcp47
            val kindSyntaxValid = parsedInfo != null && parsedTag != null &&
                isCompleteValidPlatformTag(parsedTag) &&
                (parsedInfo.syntaxValid || qualifierValidForKind(folderName, kind))
            val validScoped = kindSyntaxValid
            val known = if (validScoped) exactTagOrNull(parsedTag) ?: parsedTag else null
            val parsedNorm = parsedTag?.let(::normalizeTag)
            val matchingBindings = settings.folderBindings.filter { it.qualifier.equals(folderName, ignoreCase = true) }
            val matchingLanguageKeys = unknownProfileMatchingLanguageKeys(parsedTag, kind, settings)
            val folderOwnIdentity = matchingLanguageKeys.singleOrNull()
                ?: unknownProfileGroupsForParsedTag(parsedNorm, kind).firstOrNull()?.defaultInternalTag
                ?: parsedNorm
            var binding: FolderBinding? = null
            var resolved: String? = null
            if (matchingBindings.size > 1) {
                issues += conflictIssue(
                    normalizedRoot, displayRelative, kind, profileId, folderName, null,
                    "Multiple folder bindings exist for $folderName. Resolve the duplicate binding before translating.",
                    suffix = matchingBindings.joinToString(",") { it.id },
                    preservedIdentity = folderOwnIdentity,
                )
            } else if (matchingBindings.size == 1) {
                val candidateBinding = matchingBindings.single()
                binding = candidateBinding
                if (validScoped) {
                    val platformAgrees = unknownProfileBindingPlatformMatches(parsedNorm, candidateBinding.platformTag, kind)
                    val identityCompatible = unknownProfileBindingIdentityCompatible(candidateBinding.localeTag, parsedNorm, kind)
                    if (!platformAgrees || !identityCompatible) {
                        val ownIdentity = folderOwnIdentity ?: parsedNorm
                        issues += LocaleIssue(
                            id = LocaleIssueProjector.issueId(
                                LocaleIssueCode.BINDING_INVALID, normalizedRoot, kind, profileId, folderName,
                                ownIdentity, candidateBinding.id,
                            ),
                            code = LocaleIssueCode.BINDING_INVALID,
                            severity = LocaleIssueSeverity.BLOCKING,
                            resourceRootPath = normalizedRoot,
                            rootRelativePath = displayRelative,
                            profileId = profileId,
                            kind = kind,
                            qualifier = folderName,
                            internalLocaleTag = ownIdentity,
                            platformTag = parsedTag,
                            canonicalQualifier = null,
                            message = "Folder binding for '$folderName' references mis-bound identity '${candidateBinding.localeTag}' / platform tag '${candidateBinding.platformTag}', which does not match folder identity '$ownIdentity' under unknown profile '${profileId ?: "unresolved"}'. Remove or explicitly rebind the binding; no cross-language write or reassignment is allowed.",
                            targetInternalTag = ownIdentity,
                        )
                    } else {
                        resolved = candidateBinding.localeTag
                    }
                }
            } else if (validScoped) {
                val groups = unknownProfileGroupsForParsedTag(parsedNorm, kind)
                if (groups.isEmpty()) {
                    // Arbitrary tag not present in any platform group: a single matching row
                    // establishes the preserved identity; with zero rows the parsed tag is the
                    // sole identity; multiple matching rows remain ambiguous.
                    when (matchingLanguageKeys.size) {
                        0 -> resolved = parsedNorm ?: resolveUnscopedInternal(known, kind, settings)
                        1 -> resolved = matchingLanguageKeys.single()
                        else -> {
                            issues += LocaleIssue(
                                id = LocaleIssueProjector.issueId(
                                    LocaleIssueCode.UNBOUND_FOLDER, normalizedRoot, kind, profileId, folderName,
                                    null, "unknown-profile-unbound",
                                ),
                                code = LocaleIssueCode.UNBOUND_FOLDER,
                                severity = LocaleIssueSeverity.BLOCKING,
                                resourceRootPath = normalizedRoot,
                                rootRelativePath = displayRelative,
                                profileId = profileId,
                                kind = kind,
                                qualifier = folderName,
                                internalLocaleTag = null,
                                platformTag = parsedTag,
                                canonicalQualifier = null,
                                message = "Folder '$folderName' matches multiple settings rows (${matchingLanguageKeys.joinToString(", ")}) and no folder binding under unknown profile '${profileId ?: "unresolved"}'; bind an explicit preserved identity. No language identity was guessed.",
                                targetInternalTag = null,
                            )
                            resolved = null
                        }
                    }
                } else if (matchingLanguageKeys.size == 1) {
                    resolved = matchingLanguageKeys.single()
                } else {
                    // Zero or multiple matching language rows without a binding cannot establish
                    // a preserved internal identity; fail closed instead of inventing the parsed tag.
                    val keysLabel = if (matchingLanguageKeys.isEmpty()) "no settings row" else "multiple settings rows (${matchingLanguageKeys.joinToString(", ")})"
                    issues += LocaleIssue(
                        id = LocaleIssueProjector.issueId(
                            LocaleIssueCode.UNBOUND_FOLDER, normalizedRoot, kind, profileId, folderName,
                            matchingLanguageKeys.singleOrNull(), "unknown-profile-unbound",
                        ),
                        code = LocaleIssueCode.UNBOUND_FOLDER,
                        severity = LocaleIssueSeverity.BLOCKING,
                        resourceRootPath = normalizedRoot,
                        rootRelativePath = displayRelative,
                        profileId = profileId,
                        kind = kind,
                        qualifier = folderName,
                        internalLocaleTag = matchingLanguageKeys.singleOrNull(),
                        platformTag = parsedTag,
                        canonicalQualifier = null,
                        message = "Folder '$folderName' matches platform group '${groups.first().platformTag}' with $keysLabel and no folder binding under unknown profile '${profileId ?: "unresolved"}'; bind an explicit preserved identity. No language identity was guessed.",
                        targetInternalTag = matchingLanguageKeys.singleOrNull() ?: groups.first().defaultInternalTag,
                    )
                    resolved = null
                }
            }
            issues += LocaleIssue(
                id = LocaleIssueProjector.issueId(LocaleIssueCode.UNKNOWN_PROFILE, normalizedRoot, kind, profileId, folderName, resolved),
                code = LocaleIssueCode.UNKNOWN_PROFILE,
                severity = LocaleIssueSeverity.BLOCKING,
                resourceRootPath = normalizedRoot,
                rootRelativePath = displayRelative,
                profileId = profileId,
                kind = kind,
                qualifier = folderName,
                internalLocaleTag = resolved,
                platformTag = parsedTag,
                canonicalQualifier = null,
                message = "Unknown or untested ${kind.name} profile '${profileId ?: "unresolved"}'. Existing syntax-valid folders stay readable/translatable with no destructive binding changes, but new creation, migration and readiness are blocked. Supported profiles: ${if (kind == ResourceKind.ANDROID_RES) ANDROID_PROFILES else COMPOSE_PROFILES}.",
                targetInternalTag = resolved,
            )
            return ResolvedLocaleFolder(
                folderName, qraw, kind, profileId, null, parsedTag, null, resolved, binding, issues,
                parsedBcp47Tag = if (validScoped) parsedTag else null,
                parsedSyntaxValid = validScoped,
            )
        }

        val parsedInfo = parseFolderQualifier(qraw)
        var candidate = candidateForQualifier(folderName, kind, profileId)
        if (candidate == null) {
            candidate = parsedInfo?.let { deriveFolderCandidateExact(folderName, kind, profileId, it) }
        }
        if (candidate == null) {
            return unresolvedIssue(folderName, qraw, kind, profileId, normalizedRoot, displayRelative, settings, issues)
        }
        val group = candidate.let { c ->
            val tag = tag(c.internalTag)
            val gid = tag?.platformGroupIds?.split(',')?.firstOrNull { groupById[it]?.kind == kind.name && groupById[it]?.profile == profileId }
            gid?.let { groupById[it] }
        }
        val parsedBcp47 = parsedInfo?.bcp47 ?: candidate.bcp47Tag?.let(::normalizeTag)
        val canonicalQualifier = group?.let { g ->
            candidateById[g.canonicalCandidateId]?.qualifier
        } ?: candidate.let { c -> if (c.policy == PlatformLocalePolicyClass.CANONICAL && c.qualifier == folderName) c.qualifier else null }

        val matchingBindings = settings.folderBindings.filter { it.qualifier.equals(folderName, ignoreCase = true) }
        val approvedLegacyMapping = candidate.policy == PlatformLocalePolicyClass.LEGACY_NEEDS_MIGRATION && canonicalQualifier != null
        val unsupportedOrMalformed = candidate.policy == PlatformLocalePolicyClass.UNSUPPORTED ||
            (!candidate.syntaxValid && !approvedLegacyMapping)
        val binding: FolderBinding?
        var resolved: String?
        if (unsupportedOrMalformed) {
            // Malformed/unsupported spellings have no operable identity and must never emit
            // binding/stale conflicts or poison valid sibling folders.
            binding = null
            resolved = null
        } else if (matchingBindings.size > 1) {
            binding = null
            resolved = null
            issues += conflictIssue(
                normalizedRoot, displayRelative, kind, profileId, folderName, candidate,
                "Multiple folder bindings exist for $folderName. Resolve the duplicate binding before translating.",
                suffix = matchingBindings.joinToString(",") { it.id },
            )
        } else {
            binding = matchingBindings.singleOrNull()
            if (binding != null) {
                if (!bindingMatchesFolderIdentity(binding.localeTag, candidate, group, kind, profileId)) {
                    resolved = null
                    val groupDesc = group?.let { "platform group ${it.id} (aliases ${it.internalAliases})" }
                        ?: "exact derived qualifier ${candidate.qualifier} for '${candidate.internalTag}'"
                    val folderOwnIdentity = canonicalDefaultFor(candidate, group) ?: candidate.internalTag
                    issues += LocaleIssue(
                        id = LocaleIssueProjector.issueId(LocaleIssueCode.BINDING_INVALID, normalizedRoot, kind, profileId, folderName, folderOwnIdentity, binding.id),
                        code = LocaleIssueCode.BINDING_INVALID,
                        severity = LocaleIssueSeverity.BLOCKING,
                        resourceRootPath = normalizedRoot,
                        rootRelativePath = displayRelative,
                        profileId = profileId,
                        kind = kind,
                        qualifier = folderName,
                        internalLocaleTag = folderOwnIdentity,
                        platformTag = candidate.bcp47Tag,
                        canonicalQualifier = canonicalQualifier,
                        message = "Folder binding for '$folderName' references mis-bound identity '${binding.localeTag}', which does not belong to $groupDesc for folder identity '$folderOwnIdentity'. Remove or explicitly rebind the binding; no cross-language write or reassignment is allowed.",
                        targetInternalTag = folderOwnIdentity,
                    )
                } else {
                    resolved = binding.localeTag
                }
            } else {
                val groupKeys = groupAliasesForCandidate(candidate, group, kind, profileId)
                val existingKeys = settings.languages.keys.filter { it.lowercase(Locale.ROOT) in groupKeys }
                val possibleTags = setOfNotNull(parsedBcp47, group?.defaultInternalTag, candidate.internalTag, candidate.bcp47Tag)
                    .map { it.lowercase(Locale.ROOT) }.toSet()
                val staleBindings = settings.folderBindings.filter { other ->
                    !other.qualifier.equals(folderName, ignoreCase = true) &&
                        (other.localeTag.lowercase(Locale.ROOT) in possibleTags || other.localeTag.lowercase(Locale.ROOT) in groupKeys)
                }
                resolved = when {
                    staleBindings.isNotEmpty() -> {
                        issues += LocaleIssue(
                            id = LocaleIssueProjector.issueId(
                                LocaleIssueCode.STALE_BINDING, normalizedRoot, kind, profileId, folderName,
                                staleBindings.first().localeTag, staleBindings.joinToString(",") { it.id },
                            ),
                            code = LocaleIssueCode.STALE_BINDING,
                            severity = LocaleIssueSeverity.BLOCKING,
                            resourceRootPath = normalizedRoot,
                            rootRelativePath = displayRelative,
                            profileId = profileId,
                            kind = kind,
                            qualifier = folderName,
                            internalLocaleTag = staleBindings.first().localeTag,
                            platformTag = candidate.bcp47Tag,
                            canonicalQualifier = canonicalQualifier,
                            message = "Folder '$folderName' has no binding for this exact qualifier; existing binding(s) point elsewhere (${staleBindings.joinToString(", ") { it.qualifier }}). Rebind explicitly if this rename was intended.",
                            targetInternalTag = staleBindings.first().localeTag,
                        )
                        null
                    }
                    candidate.policy == PlatformLocalePolicyClass.CANONICAL || candidate.policy == PlatformLocalePolicyClass.ACCEPTED_ALTERNATE -> {
                        if (existingKeys.isEmpty()) {
                            group?.defaultInternalTag ?: candidate.internalTag
                        } else {
                            issues += LocaleIssue(
                                id = LocaleIssueProjector.issueId(
                                    LocaleIssueCode.UNBOUND_FOLDER, normalizedRoot, kind, profileId, folderName,
                                    existingKeys.joinToString(",") { it.lowercase(Locale.ROOT) },
                                ),
                                code = LocaleIssueCode.UNBOUND_FOLDER,
                                severity = LocaleIssueSeverity.BLOCKING,
                                resourceRootPath = normalizedRoot,
                                rootRelativePath = displayRelative,
                                profileId = profileId,
                                kind = kind,
                                qualifier = folderName,
                                internalLocaleTag = existingKeys.singleOrNull(),
                                platformTag = candidate.bcp47Tag,
                                canonicalQualifier = canonicalQualifier,
                                message = "Canonical folder '$folderName' is unbound while this root has language settings for ${existingKeys.joinToString(", ") { "'$it'" }}. Bind it explicitly or migrate; no language identity was guessed.",
                                targetInternalTag = existingKeys.singleOrNull() ?: group?.defaultInternalTag,
                            )
                            null
                        }
                    }
                    else -> {
                        val direct = parsedBcp47?.let { p -> settings.languages.keys.firstOrNull { it.equals(p, ignoreCase = true) } }
                        direct ?: when {
                            existingKeys.size == 1 -> existingKeys.single()
                            existingKeys.isEmpty() -> group?.defaultInternalTag ?: candidate.internalTag
                            else -> {
                                issues += conflictIssue(
                                    normalizedRoot, displayRelative, kind, profileId, folderName, candidate,
                                    "Legacy folder '$folderName' matches multiple settings rows (${existingKeys.joinToString(", ")}); select the row to preserve before migration.",
                                    suffix = existingKeys.joinToString(","),
                                )
                                null
                            }
                        }
                    }
                }
            }
        }

        addCandidateIssues(issues, normalizedRoot, displayRelative, kind, folderName, candidate, profile, group, canonicalQualifier, resolved)
        val otherAliases = settings.folderBindings.filter { it.id != binding?.id && it.localeTag.equals(resolved, ignoreCase = true) && !it.qualifier.equals(folderName, ignoreCase = true) }
        if (resolved != null && otherAliases.isNotEmpty()) {
            issues += conflictIssue(
                normalizedRoot, displayRelative, kind, profileId, folderName, candidate,
                "Another folder (${otherAliases.joinToString(", ") { it.qualifier }}) is bound to the same identity '$resolved'. Resolve the conflict; no merge or delete is performed.",
                suffix = otherAliases.joinToString(",") { it.id },
                relatedQualifiers = otherAliases.map { it.qualifier },
                preservedIdentity = resolved,
            )
        }
        if (binding != null) {
            if (!binding.platformTag.equals(candidate.bcp47Tag, ignoreCase = true)) {
                issues += LocaleIssue(
                    id = LocaleIssueProjector.issueId(LocaleIssueCode.STALE_BINDING, normalizedRoot, kind, profileId, folderName, resolved, binding.id),
                    code = LocaleIssueCode.STALE_BINDING,
                    severity = LocaleIssueSeverity.WARNING,
                    resourceRootPath = normalizedRoot,
                    rootRelativePath = displayRelative,
                    profileId = profileId,
                    kind = kind,
                    qualifier = folderName,
                    internalLocaleTag = resolved,
                    platformTag = candidate.bcp47Tag,
                    canonicalQualifier = canonicalQualifier,
                    message = "Binding metadata for '$folderName' names '${binding.platformTag}', while the folder now resolves to '${candidate.bcp47Tag}'. Rebind explicitly if this change was intended.",
                    targetInternalTag = resolved,
                )
            }
        }
        return finishResolution(
            folderName, qraw, kind, profileId, normalizedRoot, displayRelative, candidate, group, parsedBcp47,
            canonicalQualifier, resolved, binding, issues, parsedInfo?.syntaxValid == true,
        )
    }

    private fun finishResolution(
        folderName: String,
        qraw: String,
        kind: ResourceKind,
        profileId: String?,
        resourceRootPath: String,
        rootRelativePath: String,
        candidate: PlatformLocaleCandidateRow?,
        group: PlatformLocaleGroupRow?,
        parsedBcp47: String?,
        canonicalQualifier: String?,
        resolved: String?,
        binding: FolderBinding?,
        issues: List<LocaleIssue>,
        parsedSyntaxValid: Boolean,
    ) = ResolvedLocaleFolder(
        folderName, qraw, kind, profileId, candidate, group?.platformTag, canonicalQualifier, resolved, binding,
        issues.toList(), parsedBcp47, parsedSyntaxValid,
    )

    private fun unresolvedIssue(
        folderName: String, qraw: String, kind: ResourceKind, profileId: String?, resourceRootPath: String,
        rootRelativePath: String, settings: de.aarondietz.localizepipe.scan.LocalizePipeSettings,
        issues: MutableList<LocaleIssue>,
    ): ResolvedLocaleFolder {
        val parsedInfo = parseFolderQualifier(qraw)
        val parsed = parsedInfo?.bcp47
        val known = parsed?.let { exactTagOrNull(it) }
        val resolved = resolveUnscopedInternal(known, kind, settings)
        val firstLegacySegment = qraw.substringBefore('-')
        val malformedLegacyLanguage = firstLegacySegment.length in 2..3 &&
            firstLegacySegment.all { it.isLetter() } && firstLegacySegment.any { it.isUpperCase() }
        val malformedSyntax = parsedInfo == null && (
            qraw.startsWith("b+") || qraw.startsWith("-") || qraw.endsWith("-") ||
                qraw.contains("--") || qraw.contains("++") || malformedLegacyLanguage
        )
        val code = if (malformedSyntax) LocaleIssueCode.SYNTAX_INVALID else LocaleIssueCode.UNKNOWN_TAG
        val id = LocaleIssueProjector.issueId(code, resourceRootPath, kind, profileId, folderName, resolved)
        if (issues.none { it.id == id }) {
            issues += LocaleIssue(
                id = id,
                code = code,
                severity = LocaleIssueSeverity.BLOCKING,
                resourceRootPath = resourceRootPath,
                rootRelativePath = rootRelativePath,
                profileId = profileId,
                kind = kind,
                qualifier = folderName,
                internalLocaleTag = resolved,
                platformTag = parsed,
                canonicalQualifier = null,
                message = if (malformedSyntax) {
                    "Folder '$folderName' has malformed ${kind.name} locale qualifier syntax for profile ${profileId ?: "unknown"}. It is left untouched and not translated."
                } else {
                    "Folder '$folderName' is not a recognized syntax-valid locale qualifier for ${kind.name} profile ${profileId ?: "unknown"}. It is left untouched and not translated."
                },
            )
        }
        return ResolvedLocaleFolder(
            folderName, qraw, kind, profileId, null, parsed, null, resolved, null, issues.toList(), parsed, false,
        )
    }

    private fun resolveUnscopedInternal(
        knownTag: String?, kind: ResourceKind,
        settings: de.aarondietz.localizepipe.scan.LocalizePipeSettings,
    ): String? {
        if (knownTag == null) return null
        settings.languages.keys.firstOrNull { it.equals(knownTag, ignoreCase = true) }?.let { return it }
        val aliases = linkedSetOf(knownTag.lowercase(Locale.ROOT))
        tag(knownTag)?.platformGroupIds?.split(',')?.forEach { gid ->
            val g = groupById[gid] ?: return@forEach
            if (g.kind == kind.name) aliases += g.internalAliases.split(',').map { it.lowercase(Locale.ROOT) }
        }
        val matches = settings.languages.keys.filter { it.lowercase(Locale.ROOT) in aliases }
        if (matches.size == 1) return matches.single()
        return normalizeTag(knownTag)
    }

    private fun addCandidateIssues(
        issues: MutableList<LocaleIssue>, resourceRootPath: String, rootRelativePath: String,
        kind: ResourceKind, folderName: String, candidate: PlatformLocaleCandidateRow,
        profile: PlatformLocaleProfileRow, group: PlatformLocaleGroupRow?, canonicalQualifier: String?,
        preservedIdentity: String? = null,
    ) {
        val canonical = canonicalQualifier ?: group?.let { candidateById[it.canonicalCandidateId]?.qualifier }
        val candidateInternal = if (group?.internalAliases?.split(',')?.any { it.equals(candidate.internalTag, ignoreCase = true) } == true) candidate.internalTag else group?.defaultInternalTag ?: candidate.internalTag
        val internal = preservedIdentity?.takeIf { it.isNotBlank() } ?: candidateInternal
        val target = internal
        fun issue(
            code: LocaleIssueCode,
            severity: LocaleIssueSeverity,
            message: String,
            targetTag: String? = target,
            suffix: String = "",
        ) {
            if (issues.any { it.code == code && it.qualifier == folderName }) return
            issues += LocaleIssue(
                id = LocaleIssueProjector.issueId(code, resourceRootPath, kind, profile.id, folderName, internal, "${candidate.id}|$suffix"),
                code = code,
                severity = severity,
                resourceRootPath = resourceRootPath,
                rootRelativePath = rootRelativePath,
                profileId = profile.id,
                kind = kind,
                qualifier = folderName,
                internalLocaleTag = internal,
                platformTag = candidate.bcp47Tag,
                canonicalQualifier = canonical,
                message = message,
                evidenceRefs = candidate.evidenceRefs.split(',').filter { it.isNotBlank() },
                targetInternalTag = targetTag,
            )
        }
        val approvedLegacyMapping = candidate.policy == PlatformLocalePolicyClass.LEGACY_NEEDS_MIGRATION && canonical != null
        if (!candidate.syntaxValid && !approvedLegacyMapping) {
            issue(
                LocaleIssueCode.SYNTAX_INVALID, LocaleIssueSeverity.BLOCKING,
                "Folder '${candidate.qualifier}' is not legal ${kind.name} qualifier syntax for profile ${profile.id}.${canonical?.let { " Recommended folder: $it." } ?: ""}",
                targetTag = null,
            )
        }
        if (candidate.runtime == PlatformLocaleRuntimeStatus.VERIFIED_DOES_NOT_LOAD) {
            issue(
                LocaleIssueCode.RUNTIME_MISMATCH, LocaleIssueSeverity.BLOCKING,
                "Profile ${profile.id} does not load folder '${candidate.qualifier}'.${canonical?.let { " Recommended folder: $it." } ?: ""}",
            )
        }
        if (candidate.play == PlatformLocalePlayStatus.OBSERVED_REJECTED || candidate.play == PlatformLocalePlayStatus.DOCUMENTED_RULE_REJECTED) {
            issue(
                LocaleIssueCode.PLAY_REJECTED, LocaleIssueSeverity.BLOCKING,
                "Google Play can reject folder '${candidate.qualifier}'.${canonical?.let { " Recommended folder: $it." } ?: ""}",
                if (canonical != null) target else null,
            )
        }
        if (profile.playApplicable && candidate.syntaxValid && candidate.runtime == PlatformLocaleRuntimeStatus.VERIFIED_LOADS &&
            candidate.play == PlatformLocalePlayStatus.UNVERIFIED && candidate.policy != PlatformLocalePolicyClass.LEGACY_NEEDS_MIGRATION
        ) {
            issue(
                LocaleIssueCode.PLAY_UNVERIFIED, LocaleIssueSeverity.BLOCKING,
                "Google Play acceptance for folder '${candidate.qualifier}' is not established. Existing valid folders remain usable, but release readiness is blocked until evidence is pinned.",
            )
        }
        if (candidate.runtime == PlatformLocaleRuntimeStatus.RUNTIME_UNVERIFIED) {
            issue(
                LocaleIssueCode.RUNTIME_UNVERIFIED, LocaleIssueSeverity.BLOCKING,
                "Runtime loading for folder '${candidate.qualifier}' is not verified for profile ${profile.id}.",
            )
        }
        if (candidate.policy == PlatformLocalePolicyClass.LEGACY_NEEDS_MIGRATION && canonical != null) {
            issue(
                LocaleIssueCode.LEGACY_NEEDS_MIGRATION, LocaleIssueSeverity.WARNING,
                "Folder '${candidate.qualifier}' needs migration to the canonical platform folder.${canonical?.let { " Recommended folder: $it." } ?: ""}",
                target,
            )
        }
    }

    private fun conflictIssue(
        resourceRootPath: String, rootRelativePath: String, kind: ResourceKind, profileId: String?,
        folderName: String, candidate: PlatformLocaleCandidateRow?, message: String,
        suffix: String = "", relatedQualifiers: List<String> = emptyList(),
        preservedIdentity: String? = null,
    ): LocaleIssue {
        val identity = preservedIdentity?.takeIf { it.isNotBlank() } ?: candidate?.internalTag
        return LocaleIssue(
            id = LocaleIssueProjector.issueId(LocaleIssueCode.CONFLICT, resourceRootPath, kind, profileId, folderName, identity, suffix),
            code = LocaleIssueCode.CONFLICT,
            severity = LocaleIssueSeverity.BLOCKING,
            resourceRootPath = resourceRootPath,
            rootRelativePath = rootRelativePath,
            profileId = profileId,
            kind = kind,
            qualifier = folderName,
            internalLocaleTag = identity,
            platformTag = candidate?.bcp47Tag,
            canonicalQualifier = null,
            message = message,
            targetInternalTag = identity,
            relatedQualifiers = relatedQualifiers,
        )
    }

    private fun canonicalDefaultFor(candidate: PlatformLocaleCandidateRow?, group: PlatformLocaleGroupRow?): String? =
        group?.defaultInternalTag ?: candidate?.internalTag

    private fun groupKeysIncludes(group: PlatformLocaleGroupRow, internalTag: String): Boolean =
        group.internalAliases.split(',').any { it.equals(internalTag, ignoreCase = true) }

    private fun groupAliasesForCandidate(
        candidate: PlatformLocaleCandidateRow?, group: PlatformLocaleGroupRow?, kind: ResourceKind, profileId: String?,
    ): Set<String> {
        val fromGroup = group?.internalAliases?.split(',')?.filter { it.isNotBlank() }.orEmpty()
        val fromTag = candidate?.let { tag(it.internalTag)?.platformGroupIds?.split(',')?.filter { gid ->
            val g = groupById[gid]; g?.kind == kind.name && g?.profile == profileId
        } }?.filter { it == group?.id }.orEmpty()
        val all = (fromGroup + fromTag + listOfNotNull(candidate?.internalTag)).map { it.lowercase(Locale.ROOT) }.toSet()
        return if (all.isEmpty() && group != null) setOf(group.defaultInternalTag.lowercase(Locale.ROOT)) else all
    }

    private fun bindingMatchesFolderIdentity(
        bindingLocaleTag: String?,
        candidate: PlatformLocaleCandidateRow,
        group: PlatformLocaleGroupRow?,
        kind: ResourceKind,
        profileId: String?,
    ): Boolean {
        val normalized = normalizeTag(bindingLocaleTag) ?: return false
        if (group != null) {
            return group.internalAliases.split(',').any { it.equals(normalized, ignoreCase = true) }
        }
        // Arbitrary tag without a generated group: only the exact resolved folder candidate's
        // identity is valid. The candidate qualifier may be a canonical arbitrary spelling
        // (values-aa-rET) or an exact alternate spelling (values-b+aa+ET); both preserve aa-ET.
        return normalized.equals(candidate.internalTag, ignoreCase = true)
    }

    private fun unknownProfileGroupsForParsedTag(parsedTag: String?, kind: ResourceKind): List<PlatformLocaleGroupRow> {
        val normalized = normalizeTag(parsedTag) ?: return emptyList()
        return groupsByKindAliasLower[kind.name to normalized.lowercase(Locale.ROOT)].orEmpty()
    }

    fun unknownProfileFolderPlatformIdentities(parsedTag: String?, kind: ResourceKind): Set<String> {
        val normalizedParsed = normalizeTag(parsedTag) ?: return emptySet()
        val identities = linkedSetOf(normalizedParsed.lowercase(Locale.ROOT))
        val groups = unknownProfileGroupsForParsedTag(normalizedParsed, kind)
        for (g in groups) {
            normalizeTag(g.platformTag)?.lowercase(Locale.ROOT)?.let { identities += it }
            canonicalCandidate(g.platformTag, kind, g.profile)?.let { c ->
                normalizeTag(c.bcp47Tag)?.lowercase(Locale.ROOT)?.let { identities += it }
            }
            canonicalCandidate(g.defaultInternalTag, kind, g.profile)?.let { c ->
                normalizeTag(c.bcp47Tag)?.lowercase(Locale.ROOT)?.let { identities += it }
            }
        }
        // A deprecated literal folder code (e.g. values-iw) maps to its preferred tag identity.
        exactTagOrNull(normalizedParsed)?.let { preferred ->
            normalizeTag(preferred)?.lowercase(Locale.ROOT)?.let { identities += it }
        }
        return identities
    }

    fun unknownProfileBindingPlatformMatches(parsedTag: String?, platformTag: String?, kind: ResourceKind): Boolean {
        val normalizedPlatform = normalizeTag(platformTag) ?: return false
        return normalizedPlatform.lowercase(Locale.ROOT) in unknownProfileFolderPlatformIdentities(parsedTag, kind)
    }

    private fun unknownProfileBindingIdentityCompatible(
        localeTag: String?, parsedTag: String?, kind: ResourceKind,
    ): Boolean {
        val normalizedLocale = normalizeTag(localeTag) ?: return false
        val normalizedParsed = normalizeTag(parsedTag) ?: return false
        if (normalizedLocale.equals(normalizedParsed, ignoreCase = true)) return true
        val allowed = mutableSetOf<String>()
        for (g in unknownProfileGroupsForParsedTag(normalizedParsed, kind)) {
            g.internalAliases.split(',').filter { it.isNotBlank() }.forEach { alias ->
                allowed += (normalizeTag(alias) ?: alias).lowercase(Locale.ROOT)
            }
            normalizeTag(g.defaultInternalTag)?.lowercase(Locale.ROOT)?.let { allowed += it }
        }
        return normalizedLocale.lowercase(Locale.ROOT) in allowed
    }

    private fun unknownProfileMatchingLanguageKeys(
        parsedTag: String?, kind: ResourceKind,
        settings: de.aarondietz.localizepipe.scan.LocalizePipeSettings,
    ): Set<String> {
        val normalizedParsed = normalizeTag(parsedTag) ?: return emptySet()
        val allowed = mutableSetOf(normalizedParsed.lowercase(Locale.ROOT))
        for (g in unknownProfileGroupsForParsedTag(normalizedParsed, kind)) {
            g.internalAliases.split(',').filter { it.isNotBlank() }.forEach { alias ->
                allowed += (normalizeTag(alias) ?: alias).lowercase(Locale.ROOT)
            }
            normalizeTag(g.defaultInternalTag)?.lowercase(Locale.ROOT)?.let { allowed += it }
            normalizeTag(g.platformTag)?.lowercase(Locale.ROOT)?.let { allowed += it }
        }
        return settings.languages.keys.filter { key -> (normalizeTag(key) ?: key).lowercase(Locale.ROOT) in allowed }.toSet()
    }

    fun qualifierValidForKind(folderName: String, kind: ResourceKind): Boolean =
        profilesFor(kind).any { p ->
            candidatesByExactQualifier[Triple(folderName, kind.name, p.id)].orEmpty()
                .any { it.syntaxValid && it.policy != PlatformLocalePolicyClass.UNSUPPORTED }
        }

    fun candidateForFolderQualifier(
        qualifier: String,
        kind: ResourceKind,
        profileId: String?,
    ): PlatformLocaleCandidateRow? {
        candidateForQualifier(qualifier, kind, profileId)?.let { return it }
        val p = profileId ?: return null
        if (profile(p)?.kind != kind.name) return null
        if (!qualifier.startsWith("values-")) return null
        val parsed = parseFolderQualifier(qualifier.removePrefix("values-")) ?: return null
        return deriveFolderCandidateExact(qualifier, kind, p, parsed)
    }

    fun bindingIdentityMatchesQualifier(
        localeTag: String?,
        qualifier: String,
        kind: ResourceKind,
        profileId: String?,
    ): Boolean {
        val candidate = candidateForFolderQualifier(qualifier, kind, profileId) ?: return false
        if (!candidate.syntaxValid) return false
        val group = groupForTag(candidate.internalTag, kind, profileId)
        return bindingMatchesFolderIdentity(localeTag, candidate, group, kind, profileId)
    }

    fun validateBindingTag(localeTag: String?, kind: ResourceKind, profileId: String?): Boolean {
        val normalized = normalizeTag(localeTag) ?: return false
        if (normalized.isEmpty() || normalized.equals("und", ignoreCase = true)) return false
        val p = profileId ?: return false
        val profile = profile(p) ?: return false
        if (profile.kind != kind.name) return false
        val lower = normalized.lowercase(Locale.ROOT)
        if (tagByLower.containsKey(lower)) {
            return candidateByTagAndKey[Triple(lower, kind.name, p)].orEmpty()
                .any { it.policy == PlatformLocalePolicyClass.CANONICAL } ||
                classifyArbitraryTag(normalized, kind, p) != null
        }
        return classifyArbitraryTag(normalized, kind, p) != null
    }

    private data class ParsedQualifier(val bcp47: String, val policyFallback: PlatformLocalePolicyClass, val syntaxValid: Boolean)

    private fun parseFolderQualifier(qraw: String): ParsedQualifier? = parseFolderQualifierInternal(qraw)

    private fun parseFolderQualifierInternal(qraw: String): ParsedQualifier? {
        if (qraw.isBlank()) return null
        if (qraw.startsWith("b+")) {
            val rawParts = qraw.split('+')
            if (rawParts.size < 2 || rawParts[0] != "b" || rawParts.drop(1).any { it.isBlank() }) return null
            val rawSubtags = rawParts.drop(1)
            // Each b+ part must be exactly one raw subtag; embedded '-'/'_' or extra text is malformed.
            if (rawSubtags.any { !it.matches(Regex("[A-Za-z]{2,4}|[0-9]{3}")) }) return null
            // Validate raw b+ subtags positionally before normalization: language [a-z]{2,3},
            // optional script [A-Za-z]{4}, optional region [A-Za-z]{2}|[0-9]{3}. This rejects
            // legacy rXX subtags inside b+ (they are not region subtags) and misplaced extras.
            if (!rawSubtags[0].matches(Regex("[a-z]{2,3}"))) return null
            var bIndex = 1
            if (bIndex < rawSubtags.size && rawSubtags[bIndex].matches(Regex("[A-Za-z]{4}"))) bIndex++
            if (bIndex < rawSubtags.size && rawSubtags[bIndex].matches(Regex("[A-Za-z]{2}|[0-9]{3}"))) bIndex++
            if (bIndex != rawSubtags.size) return null
            val tag = normalizeTag(rawSubtags.joinToString("-")) ?: return null
            if (tag.isBlank()) return null
            val syntax = isBcp47Syntax(tag)
            return ParsedQualifier(tag, if (syntax) PlatformLocalePolicyClass.ACCEPTED_ALTERNATE else PlatformLocalePolicyClass.UNSUPPORTED, syntax)
        }
        val rawParts = qraw.split('-')
        if (rawParts.any { it.isBlank() }) return null
        val parts = rawParts
        if (parts.isEmpty()) return null
        // Legacy Android qualifiers require a lowercase language subtag; never case-fold a
        // folder spelling such as values-EN into a different valid identity.
        if (!parts[0].matches(Regex("[a-z]{2,3}"))) return null
        val lang = parts[0]
        if (!PlatformLocaleGenerated.validLanguageCodes.contains(lang) || lang == "und") return null
        if (parts.size == 1) {
            val syntax = lang.length == 2
            return ParsedQualifier(lang, if (syntax) PlatformLocalePolicyClass.CANONICAL else PlatformLocalePolicyClass.UNSUPPORTED, syntax)
        }
        if (parts.size == 2 && parts[1].matches(Regex("r[A-Za-z]{2}"))) {
            // Android legacy qualifiers require uppercase rRR (values-en-rGB); lowercase is malformed.
            if (!parts[1].matches(Regex("r[A-Z]{2}"))) {
                return ParsedQualifier(normalizeTag(qraw) ?: qraw, PlatformLocalePolicyClass.UNSUPPORTED, false)
            }
            val region = parts[1].drop(1).uppercase(Locale.ROOT)
            val syntax = lang.length == 2 && PlatformLocaleGenerated.validRegionCodes.contains(region)
            return ParsedQualifier("$lang-$region", if (syntax) PlatformLocalePolicyClass.CANONICAL else PlatformLocalePolicyClass.UNSUPPORTED, syntax)
        }
        if (parts.size == 2 && parts[1].matches(Regex("[A-Za-z]{2}|\\d{3}"))) {
            // Bare region without legacy 'r' or b+ spelling is malformed for both kinds.
            val region = parts[1].uppercase(Locale.ROOT)
            return ParsedQualifier("$lang-$region", PlatformLocalePolicyClass.UNSUPPORTED, false)
        }
        return ParsedQualifier(normalizeTag(qraw) ?: qraw, PlatformLocalePolicyClass.UNSUPPORTED, false)
    }

    private fun deriveFolderCandidateExact(
        folderName: String, kind: ResourceKind, profileId: String, parsedInfo: ParsedQualifier,
    ): PlatformLocaleCandidateRow? {
        val profile = profile(profileId) ?: return null
        if (profile.kind != kind.name) return null
        val normalized = normalizeTag(parsedInfo.bcp47) ?: return null
        val completeSyntax = parsedInfo.syntaxValid && isCompleteValidPlatformTag(normalized)
        if (!completeSyntax) {
            return PlatformLocaleCandidateRow(
                internalTag = normalized,
                id = "dynamic-invalid:${kind.name}:$profileId:$normalized:$folderName",
                qualifier = folderName,
                kind = kind.name,
                profile = profileId,
                bcp47Tag = normalized,
                syntaxValid = false,
                runtimeStatus = PlatformLocaleRuntimeStatus.NOT_APPLICABLE.name,
                policyClass = PlatformLocalePolicyClass.UNSUPPORTED.name,
                playStatus = PlatformLocalePlayStatus.NOT_APPLICABLE.name,
                evidenceRefs = "general:bcp47-syntax-invalid",
                reason = "folder spelling is malformed or does not encode a complete IANA-valid platform identity",
            )
        }
        val dynamicCanonical = classifyArbitraryTag(normalized, kind, profileId)
            ?: return null
        if (dynamicCanonical.qualifier == folderName && dynamicCanonical.internalTag.equals(normalized, ignoreCase = true)) {
            return dynamicCanonical
        }
        // Valid complete tag but an unregistered/exact alternate spelling: keep its own
        // exact-spelling candidate and never inherit the canonical candidate's evidence.
        // Dynamic Compose candidates have no pinned Compose runtime evidence, so they
        // remain runtime-unverified on every Compose profile until exact evidence exists.
        val isCompose = kind == ResourceKind.COMPOSE_RESOURCES
        val runtime = if (isCompose) {
            PlatformLocaleRuntimeStatus.RUNTIME_UNVERIFIED
        } else {
            PlatformLocaleRuntimeStatus.VERIFIED_LOADS
        }
        val play = if (isCompose) PlatformLocalePlayStatus.NOT_APPLICABLE else PlatformLocalePlayStatus.UNVERIFIED
        return PlatformLocaleCandidateRow(
            internalTag = normalized,
            id = "dynamic-exact:${kind.name}:$profileId:$normalized:$folderName",
            qualifier = folderName,
            kind = kind.name,
            profile = profileId,
            bcp47Tag = normalized,
            syntaxValid = true,
            runtimeStatus = runtime.name,
            policyClass = PlatformLocalePolicyClass.ACCEPTED_ALTERNATE.name,
            playStatus = play.name,
            evidenceRefs = "general:bcp47-classifier,aapt2:qualifier-rule",
            reason = "syntax-valid exact folder spelling without canonical registry evidence; Play/runtime evidence is unverified",
        )
    }

    fun classifyArbitraryTag(tag: String?, kind: ResourceKind, profileId: String?): PlatformLocaleCandidateRow? {
        val normalized = normalizeTag(tag) ?: return null
        val p = profileId ?: return null
        val profile = profile(p) ?: return null
        if (profile.kind != kind.name) return null
        val lower = normalized.lowercase(Locale.ROOT)
        if (tagByLower.containsKey(lower)) {
            // Known registry tag: exact canonical candidate only. Unsupported/variant/extension
            // tags must never be collapsed into a shorter base tag.
            return candidateByTagAndKey[Triple(lower, kind.name, p)].orEmpty()
                .firstOrNull { it.policy == PlatformLocalePolicyClass.CANONICAL }
        }
        if (lower == "und" || lower.startsWith("x-")) return null
        val parsed = parseTagParts(normalized) ?: return null
        val canonicalTag = normalizeTag(listOfNotNull(parsed.language, parsed.script, parsed.region).joinToString("-")) ?: return null
        val existing = candidateByTagAndKey[Triple(canonicalTag.lowercase(Locale.ROOT), kind.name, p)].orEmpty()
            .firstOrNull { it.policy == PlatformLocalePolicyClass.CANONICAL }
        if (existing != null) return existing
        val q = deriveCanonicalQualifier(canonicalTag, kind, p) ?: return null
        val qualifier = "values-$q"
        val isCompose = kind == ResourceKind.COMPOSE_RESOURCES
        return PlatformLocaleCandidateRow(
            internalTag = canonicalTag,
            id = "arbitrary:${kind.name}:$p:$canonicalTag:$qualifier",
            qualifier = qualifier,
            kind = kind.name,
            profile = p,
            bcp47Tag = canonicalTag,
            syntaxValid = true,
            runtimeStatus = if (isCompose) {
                PlatformLocaleRuntimeStatus.RUNTIME_UNVERIFIED.name
            } else {
                PlatformLocaleRuntimeStatus.VERIFIED_LOADS.name
            },
            policyClass = PlatformLocalePolicyClass.CANONICAL.name,
            playStatus = if (isCompose) PlatformLocalePlayStatus.NOT_APPLICABLE.name else PlatformLocalePlayStatus.UNVERIFIED.name,
            evidenceRefs = "general:bcp47-classifier,aapt2:qualifier-rule",
            reason = "arbitrary valid tag; runtime/Play acceptance unverified",
        )
    }

    private fun deriveCanonicalQualifier(tag: String, kind: ResourceKind, profileId: String?): String? {
        val p = profileId ?: return null
        val profile = profile(p) ?: return null
        if (profile.kind != kind.name) return null
        val parsed = parseTagParts(tag) ?: return null
        val isCompose = kind == ResourceKind.COMPOSE_RESOURCES
        var lang = parsed.language
        var region = parsed.region
        val script = parsed.script
        if (isCompose) {
            if (lang == "jw") lang = "jv"
            if (lang == "mo") { lang = "ro"; if (region.isNullOrBlank()) region = "MD" }
            if (lang == "bh") lang = "bih"
        } else {
            if (lang == "he") lang = "iw"
            else if (lang == "id") lang = "in"
            else if (lang == "yi") lang = "ji"
            else if (lang == "jw") lang = "jv"
            else if (lang == "mo") { lang = "ro"; if (region.isNullOrBlank()) region = "MD" }
            else if (lang == "bh") lang = "bih"
        }
        return when {
            isCompose -> when {
                script != null -> "b+$lang+$script" + (region?.let { "+$it" } ?: "")
                region != null -> "b+$lang+$region"
                lang.length == 2 -> lang
                else -> "b+$lang"
            }
            script != null -> "b+$lang+$script" + (region?.let { "+$it" } ?: "")
            lang.length == 2 && region != null && region.matches(Regex("[A-Z]{2}")) -> "$lang-r$region"
            lang.length == 2 && region == null -> lang
            else -> "b+$lang" + (region?.let { "+$it" } ?: "")
        }
    }

    private data class TagParts(val language: String, val script: String?, val region: String?)

    /** Strict complete-tag parse: variants, extensions and extlangs fail closed (unsupported). */
    private fun parseTagParts(tag: String): TagParts? {
        val normalized = normalizeTag(tag) ?: return null
        val parts = normalized.split('-').filter { it.isNotBlank() }
        if (parts.isEmpty()) return null
        val lang = parts[0].lowercase(Locale.ROOT)
        if (!lang.matches(Regex("[a-z]{2,3}"))) return null
        if (!PlatformLocaleGenerated.validLanguageCodes.contains(lang) || lang == "und") return null
        var index = 1
        var script: String? = null
        var region: String? = null
        if (index < parts.size && parts[index].matches(Regex("[A-Za-z]{4}"))) {
            val s = parts[index][0].uppercase(Locale.ROOT) + parts[index].substring(1).lowercase(Locale.ROOT)
            if (!PlatformLocaleGenerated.validScriptCodes.contains(s)) return null
            script = s
            index++
        }
        if (index < parts.size && parts[index].matches(Regex("[A-Za-z]{2}|\\d{3}"))) {
            val r = parts[index].uppercase(Locale.ROOT)
            if (!PlatformLocaleGenerated.validRegionCodes.contains(r)) return null
            region = r
            index++
        }
        if (index != parts.size) return null // variants, extensions, private-use and extlangs unsupported
        return TagParts(lang, script, region)
    }

    private fun isBcp47Syntax(tag: String): Boolean = parseTagParts(tag) != null

    private fun isCompleteValidPlatformTag(tag: String): Boolean = parseTagParts(tag) != null

    private fun exactTagOrNull(normalized: String): String? {
        val lower = normalized.lowercase(Locale.ROOT)
        tagByLower[lower]?.let { return it.internalTag }
        // deprecated/mapped exact forms can resolve to preferred tag; do not base-fallback here.
        PlatformLocaleGenerated.deprecatedPreferred[lower]?.let { pref ->
            val prefNorm = normalizeTag(pref) ?: return@let
            tagByLower[prefNorm.lowercase(Locale.ROOT)]?.let { return it.internalTag }
        }
        return null
    }

    fun normalizeTag(input: String?): String? {
        val trimmed = input?.trim()?.replace('_', '-')?.takeIf { it.isNotEmpty() } ?: return null
        // Never silently collapse or drop blank subtags: malformed separators are invalid.
        if (trimmed.startsWith("-") || trimmed.endsWith("-") || trimmed.contains("--")) return null
        val parts = trimmed.split('-')
        if (parts.isEmpty() || parts.any { it.isBlank() }) return null
        return parts.mapIndexed { index, raw ->
            when {
                index == 0 -> raw.lowercase(Locale.ROOT)
                raw.length == 4 && raw.all { it.isLetter() } -> raw.lowercase(Locale.ROOT).replaceFirstChar { it.titlecase(Locale.ROOT) }
                raw.length == 2 && raw.all { it.isLetter() } -> raw.uppercase(Locale.ROOT)
                raw.length == 3 && raw.all { it.isDigit() } -> raw
                else -> raw.lowercase(Locale.ROOT)
            }
        }.joinToString("-")
    }

    fun catalogEntries(kind: ResourceKind, profileId: String?): List<PlatformLocaleCatalogEntry> {
        val p = profileId ?: return emptyList()
        val grouped = PlatformLocaleGenerated.groups
            .filter { it.kind == kind.name && it.profile == p }
            .map { g ->
                val aliases = g.internalAliases.split(',').filter { it.isNotBlank() }
                val defaultTag = tag(g.defaultInternalTag)?.displayName ?: g.displayName
                val canonical = candidateById[g.canonicalCandidateId]
                PlatformLocaleCatalogEntry(
                    defaultInternalTag = g.defaultInternalTag,
                    aliases = aliases,
                    displayName = defaultTag,
                    platformTag = g.platformTag,
                    canonicalQualifier = canonical?.qualifier ?: "values-${g.defaultInternalTag}",
                    kind = kind,
                    profileId = p,
                    groupId = g.id,
                    candidate = canonical,
                )
            }
        return grouped.sortedWith(compareBy<PlatformLocaleCatalogEntry> { it.displayName.lowercase(Locale.ROOT) }.thenBy { it.defaultInternalTag.lowercase(Locale.ROOT) })
    }

    fun searchCatalog(query: String, kind: ResourceKind, profileId: String?): List<PlatformLocaleCatalogEntry> =
        searchCatalogRanked(query, kind, profileId).map { it.entry }

    fun searchCatalogRanked(query: String, kind: ResourceKind, profileId: String?): List<LocaleSearchResult> {
        val entries = catalogEntries(kind, profileId)
        val q = normalizeSearchQuery(query)
        if (q.isEmpty()) return entries.map { LocaleSearchResult(it, 4) }
        fun displayNames(entry: PlatformLocaleCatalogEntry): List<String> =
            (listOf(entry.defaultInternalTag) + entry.aliases + entry.platformTag).map { LocaleDisplayUtil.localeDisplayName(it).lowercase(Locale.ROOT) }
        fun codeFields(entry: PlatformLocaleCatalogEntry): List<String> =
            (entry.aliases + entry.defaultInternalTag + entry.platformTag + entry.canonicalQualifier.removePrefix("values-")).map { normalizeSearchQuery(it) }
        return entries.mapNotNull { entry ->
            val codes = codeFields(entry)
            val names = displayNames(entry) + entry.displayName.lowercase(Locale.ROOT)
            val rank = when {
                codes.any { it == q } -> 0
                names.any { normalizeSearchQuery(it) == q } -> 1
                names.any { it.startsWith(q) } -> 2
                codes.any { it.startsWith(q) || it.contains(q) } -> 3
                names.any { it.contains(q) } -> 3
                else -> null
            }
            rank?.let { LocaleSearchResult(entry, it) }
        }.sortedWith(compareBy<LocaleSearchResult> { it.rank }.thenBy { it.entry.displayName.lowercase(Locale.ROOT) }.thenBy { it.entry.defaultInternalTag.lowercase(Locale.ROOT) })
    }

    private fun normalizeSearchQuery(input: String): String {
        var q = input.trim().replace('_', '-').lowercase(Locale.ROOT)
        if (q.startsWith("values-")) q = q.removePrefix("values-")
        return q
    }

    fun displayLabel(entry: PlatformLocaleCatalogEntry): String {
        val name = LocaleDisplayUtil.localeDisplayName(entry.defaultInternalTag)
        val code = entry.defaultInternalTag
        val platform = entry.platformTag
        val folder = entry.canonicalQualifier
        return when {
            entry.aliases.size > 1 -> "$name — $code · $platform · $folder"
            name.equals(code, ignoreCase = true) -> "$code · $folder ($platform)"
            else -> "$code ($name) · $folder ($platform)"
        }
    }


    fun catalogEntryForTag(rawTag: String?, kind: ResourceKind, profileId: String?): PlatformLocaleCatalogEntry? {
        val normalized = normalizeTag(rawTag) ?: return null
        val p = profileId ?: return null
        val group = groupForTag(normalized, kind, p)
        if (group != null) {
            val aliases = group.internalAliases.split(',').filter { it.isNotBlank() }
            val canonical = candidateById[group.canonicalCandidateId]
            return PlatformLocaleCatalogEntry(
                defaultInternalTag = group.defaultInternalTag,
                aliases = aliases,
                displayName = tag(group.defaultInternalTag)?.displayName ?: group.displayName,
                platformTag = group.platformTag,
                canonicalQualifier = canonical?.qualifier ?: "values-${group.defaultInternalTag}",
                kind = kind,
                profileId = p,
                groupId = group.id,
                candidate = canonical,
            )
        }
        val candidate = candidateByTagAndKey[Triple(normalized.lowercase(Locale.ROOT), kind.name, p)]?.firstOrNull { it.policy == PlatformLocalePolicyClass.CANONICAL }
            ?: classifyArbitraryTag(normalized, kind, p) ?: return null
        return PlatformLocaleCatalogEntry(
            defaultInternalTag = normalized,
            aliases = listOf(normalized),
            displayName = tag(normalized)?.displayName ?: normalized,
            platformTag = candidate.bcp47Tag,
            canonicalQualifier = candidate.qualifier,
            kind = kind,
            profileId = p,
            groupId = "dynamic:${kind.name}:$p:${candidate.bcp47Tag}",
            candidate = candidate,
        )
    }

    /**
     * Add Language preflight shared by dialog and applier: platform-equivalent existing folders
     * (including legacy/unbound ones already resolved into existingLocaleTags) are conflicts.
     */
    fun addLanguageConflict(
        rawTag: String?,
        kind: ResourceKind,
        profileId: String?,
        existingLocaleTags: Collection<String>,
        existingSettings: de.aarondietz.localizepipe.scan.LocalizePipeSettings = de.aarondietz.localizepipe.scan.LocalizePipeSettings(),
    ): LanguageAddRefusal? {
        val normalized = normalizeTag(rawTag) ?: return LanguageAddRefusal(LocaleIssueCode.UNKNOWN_TAG, "Locale tag must not be empty.")
        val internalTag = freshInternalTag(normalized, kind, profileId) ?: normalized
        val candidate = canonicalCandidate(internalTag, kind, profileId) ?: classifyArbitraryTag(internalTag, kind, profileId)
        addRefusal(candidate, profileId)?.let { return it }
        val targetQualifier = candidate!!.qualifier
        val groupAliases = groupAliases(internalTag, kind, profileId) + normalized.lowercase(Locale.ROOT)
        for (existing in existingLocaleTags) {
            val existingNorm = normalizeTag(existing)?.lowercase(Locale.ROOT) ?: existing.lowercase(Locale.ROOT)
            if (existingNorm in groupAliases || existingNorm == internalTag.lowercase(Locale.ROOT)) {
                return LanguageAddRefusal(LocaleIssueCode.CONFLICT, "This language or platform-equivalent folder is already present in the selected root ('$existing'). Migrate/resolve the existing folder instead of adding a duplicate.", targetQualifier)
            }
            val existingEntry = catalogEntryForTag(existing, kind, profileId)
            if (existingEntry?.canonicalQualifier == targetQualifier) {
                return LanguageAddRefusal(LocaleIssueCode.CONFLICT, "Existing locale '$existing' already maps to platform target '$targetQualifier'.", targetQualifier)
            }
        }
        for (existingKey in existingSettings.languages.keys) {
            if (existingKey.lowercase(Locale.ROOT) in groupAliases) {
                return LanguageAddRefusal(LocaleIssueCode.CONFLICT, "Existing settings key '$existingKey' belongs to this platform language group; bind or migrate it instead of creating a duplicate.", targetQualifier)
            }
        }
        return null
    }

    fun sha256(input: String): String = MessageDigest.getInstance("SHA-256")
        .digest(input.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }

    fun bindingId(scopeKey: String, platformTag: String, qualifier: String): String =
        sha256("$scopeKey|$platformTag|$qualifier").take(16)

    fun bindingFingerprint(binding: FolderBinding): String =
        sha256("${binding.schemaVersion}|${binding.id}|${binding.platformTag}|${binding.qualifier}|${binding.localeTag}|${binding.originOperationId.orEmpty()}")

    /**
     * Deterministic bindings for canonical folders that already exist on disk and have a persisted
     * language row. Never guesses ambiguous identities, never overwrites existing bindings, and never
     * binds a legacy/nonexistent folder. Call this inside the same settings-save/update transaction.
     */
    fun ensureCanonicalBindings(
        resourceRootPath: String,
        kind: ResourceKind,
        profileId: String?,
        languages: Map<String, *>,
        existingBindings: List<FolderBinding>,
    ): List<FolderBinding> {
        val p = profileId ?: return existingBindings
        val root = runCatching { Path.of(resourceRootPath.replace('\\', '/')) }.getOrNull() ?: return existingBindings
        val byQualifier = linkedMapOf<String, MutableList<Pair<String, PlatformLocaleCandidateRow>>>()
        for (key in languages.keys) {
            val normalized = normalizeTag(key) ?: continue
            val candidate = canonicalCandidate(normalized, kind, p)
                ?: classifyArbitraryTag(normalized, kind, p)?.takeIf { it.policy == PlatformLocalePolicyClass.CANONICAL }
                ?: continue
            if (!candidate.syntaxValid) continue
            if (!Files.isDirectory(root.resolve(candidate.qualifier))) continue
            byQualifier.getOrPut(candidate.qualifier.lowercase(Locale.ROOT)) { mutableListOf() }.add(key to candidate)
        }
        if (byQualifier.isEmpty()) return existingBindings
        val relative = de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore.rootRelativePath(resourceRootPath)
        val scopeKey = de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore.scopeKey(kind, relative)
        val result = existingBindings.toMutableList()
        for (entries in byQualifier.values) {
            val keys = entries.map { it.first.lowercase(Locale.ROOT) }.distinct()
            if (keys.size != 1) continue // ambiguous multiple internal rows in one group: never guess.
            val (key, candidate) = entries.first()
            val qualifier = candidate.qualifier
            if (result.any { it.qualifier.equals(qualifier, ignoreCase = true) }) continue
            if (result.any { it.localeTag.equals(key, ignoreCase = true) }) continue // preserve stale explicit binding
            result += FolderBinding(
                schemaVersion = 1,
                id = bindingId(scopeKey, candidate.bcp47Tag, qualifier),
                platformTag = candidate.bcp47Tag,
                qualifier = qualifier,
                localeTag = key,
                originOperationId = "auto-bind-settings-save",
            )
        }
        return result
    }
}
