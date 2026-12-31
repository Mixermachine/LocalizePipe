package de.aarondietz.localizepipe.apply

import de.aarondietz.localizepipe.model.*
import de.aarondietz.localizepipe.scan.*
import kotlinx.serialization.json.*
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.util.UUID

data class MigrationRequest(
    val resourceRootPath: String,
    val kind: ResourceKind,
    val profileId: String?,
    val sourceQualifier: String,
    val targetQualifier: String,
    val preservedLocaleTag: String,
)

data class LocaleMigrationPreview(
    val resourceRootPath: String,
    val kind: ResourceKind,
    val profileId: String,
    val sourceQualifier: String,
    val targetQualifier: String,
    val sourcePath: String,
    val targetPath: String,
    val preservedLocaleTag: String,
    val binding: FolderBinding,
    val sourceFingerprint: String,
    val settingsFingerprint: String,
    val metadataFingerprint: String,
    val affectedLanguages: Map<String, LanguageSettings>,
)

sealed class MigrationPreviewResult {
    data class Valid(val preview: LocaleMigrationPreview) : MigrationPreviewResult()
    data class Blocked(val code: String, val message: String, val conflicts: List<String> = emptyList()) : MigrationPreviewResult()
}

sealed class LocaleMigrationOutcome {
    data class Completed(
        val operationId: String,
        val sourceQualifier: String,
        val targetQualifier: String,
        val preservedLocaleTag: String,
        val recovered: Boolean = false,
    ) : LocaleMigrationOutcome()

    data class Blocked(val code: String, val message: String, val conflicts: List<String> = emptyList()) : LocaleMigrationOutcome()
}

sealed class RecoveryOutcome {
    data object NoJournal : RecoveryOutcome()
    data class Completed(val operationId: String, val targetQualifier: String, val preservedLocaleTag: String) : RecoveryOutcome()
    data class Diagnostic(val code: String, val message: String) : RecoveryOutcome()
}

data class LocaleMigrationJournal(
    val schemaVersion: Int = 1,
    val operationId: String,
    val scopeKey: String,
    val rootRelativePath: String,
    val kind: String,
    val profile: String,
    val sourceQualifier: String,
    val targetQualifier: String,
    val platformTag: String,
    val preservedLocaleTag: String,
    val sourceFingerprint: String,
    val targetFingerprint: String,
    val bindingFingerprint: String,
    val settingsFingerprint: String,
    val metadataFingerprint: String,
    val nextStep: String,
    val precondition: String = "",
)

/**
 * Explicit, journaled, per-root folder migration. Internal settings keys, steering, overrides,
 * instructions, provenance, modes and source hashes are never rewritten. Only the folder path
 * changes and a root-scoped binding is added.
 */
object LocaleMigrationEngine {
    private val json = Json { prettyPrint = true }
    private val STEPS = listOf("WRITE_BINDING", "RENAME_FOLDER", "VERIFY")

    fun journalPath(resourceRootPath: String, kind: ResourceKind): String {
        val parent = Path.of(resourceRootPath.replace('\\', '/')).parent?.toString() ?: resourceRootPath
        val relative = LocalizePipeSettingsStore.rootRelativePath(resourceRootPath)
        val hash = PlatformLocaleRegistry.sha256(relative).take(12)
        return "$parent/localizepipe-locale-migration-${kind.name}-$hash.json"
    }

    fun preview(request: MigrationRequest): MigrationPreviewResult {
        val rootPath = Path.of(request.resourceRootPath.replace('\\', '/')).normalize()
        if (!Files.isDirectory(rootPath)) return MigrationPreviewResult.Blocked("ROOT_MISSING", "Resource root does not exist: ${request.resourceRootPath}")
        val profile = request.profileId?.let { PlatformLocaleRegistry.profile(it) }
            ?: return MigrationPreviewResult.Blocked("UNKNOWN_PROFILE", "Project profile is unknown; migration is blocked. Supported profiles: Android ${PlatformLocaleRegistry.ANDROID_PROFILES}; Compose ${PlatformLocaleRegistry.COMPOSE_PROFILES}.")
        if (profile.kind != request.kind.name) return MigrationPreviewResult.Blocked("UNKNOWN_PROFILE", "Profile ${profile.id} does not match resource kind ${request.kind}.")
        val sourceQualifier = request.sourceQualifier.trim().takeIf { it.startsWith("values-") && it != "values" }
            ?: return MigrationPreviewResult.Blocked("INVALID_SOURCE", "Source qualifier must be a specific values-* folder.")
        val targetQualifier = request.targetQualifier.trim().takeIf { it.startsWith("values-") }
            ?: return MigrationPreviewResult.Blocked("INVALID_TARGET", "Target qualifier must be a values-* folder.")
        if (sourceQualifier == targetQualifier) return MigrationPreviewResult.Blocked("NO_OP", "Source and target folders are identical; no migration is needed.")
        val sourcePath = rootPath.resolve(sourceQualifier)
        val targetPath = rootPath.resolve(targetQualifier)
        if (!Files.isDirectory(sourcePath)) return MigrationPreviewResult.Blocked("SOURCE_MISSING", "Source folder does not exist: $sourcePath")
        if (Files.exists(targetPath)) return MigrationPreviewResult.Blocked("TARGET_EXISTS", "Target folder already exists: $targetPath")
        val journalFile = Path.of(journalPath(request.resourceRootPath, request.kind))
        if (Files.exists(journalFile)) return MigrationPreviewResult.Blocked("JOURNAL_EXISTS", "A locale migration journal already exists; recover or resolve it before starting another migration.")

        val preserved = PlatformLocaleRegistry.normalizeTag(request.preservedLocaleTag)
            ?: return MigrationPreviewResult.Blocked("NO_IDENTITY", "An explicit preserved internal locale identity is required.")
        val settingsRead = LocalizePipeSettingsStore.loadForRoot(request.resourceRootPath, request.kind)
        if (settingsRead is SettingsReadResult.Failure) return MigrationPreviewResult.Blocked(settingsRead.code.name, settingsRead.message)
        val settingsOk = settingsRead as SettingsReadResult.Ok
        val settings = settingsOk.scope
        val metadataRead = SourceChangeMetadataStore.loadForRoot(request.resourceRootPath, request.kind)
        if (metadataRead is SourceMetadataReadResult.Failure) return MigrationPreviewResult.Blocked(metadataRead.code.name, metadataRead.message)
        val metadataOk = metadataRead as SourceMetadataReadResult.Ok

        val loadedSettings = LocalizePipeSettings(settingsOk.scope.languages, settingsOk.scope.folderBindings, settingsOk.scope.kind, settingsOk.scope.rootRelativePath, settingsOk.document.rootScopes)
        val sourceResolution = PlatformLocaleRegistry.resolveFolder(sourceQualifier, request.kind, request.profileId, request.resourceRootPath, loadedSettings)
        val sourceCandidate = sourceResolution.candidate
            ?: return MigrationPreviewResult.Blocked("UNKNOWN_SOURCE", "Source folder is not recognized: $sourceQualifier")
        if (sourceCandidate.policy == PlatformLocalePolicyClass.CANONICAL && PlatformLocaleRegistry.acceptedRelease(sourceCandidate, request.profileId)) {
            // Explicit canonicalization of a canonical folder is a no-op unless an accepted alternate spelling is source.
            return MigrationPreviewResult.Blocked("NO_MIGRATION_NEEDED", "Source folder is already canonical for profile ${request.profileId}.")
        }
        if (!sourceCandidate.syntaxValid && sourceCandidate.policy != PlatformLocalePolicyClass.LEGACY_NEEDS_MIGRATION) {
            return MigrationPreviewResult.Blocked("UNSUPPORTED_SOURCE", "Source folder '$sourceQualifier' is unsupported and has no verified migration mapping.")
        }

        val group = PlatformLocaleRegistry.groupForTag(preserved, request.kind, request.profileId)
        val targetCandidate = PlatformLocaleRegistry.canonicalCandidate(preserved, request.kind, request.profileId)
            ?: return MigrationPreviewResult.Blocked("NO_TARGET", "No canonical target candidate exists for preserved identity '$preserved' on ${request.kind}/${request.profileId}.")
        if (targetCandidate.qualifier != targetQualifier) {
            return MigrationPreviewResult.Blocked("TARGET_NOT_CANONICAL", "Target '$targetQualifier' is not the selected canonical folder for '$preserved' (expected '${targetCandidate.qualifier}').")
        }
        if (!targetCandidate.syntaxValid) return MigrationPreviewResult.Blocked("TARGET_INVALID", "Target '$targetQualifier' is not valid syntax.")
        val targetRefusal = PlatformLocaleRegistry.addRefusal(targetCandidate, request.profileId)
        if (targetRefusal != null) return MigrationPreviewResult.Blocked("TARGET_NOT_ACCEPTED", targetRefusal.message, listOfNotNull(targetCandidate.qualifier))
        // The preserved identity and target must belong to the SAME platform group as the
        // source folder whose strings are being renamed. Never allow a cross-language rename
        // such as values-he -> values-fr by selecting preservedLocaleTag=fr.
        val sourceGroup = PlatformLocaleRegistry.groupForTag(sourceCandidate.internalTag, request.kind, request.profileId)
        val targetGroup = PlatformLocaleRegistry.groupForTag(preserved, request.kind, request.profileId)
        val identityMatches = when {
            sourceGroup != null && targetGroup != null -> sourceGroup.id == targetGroup.id
            sourceGroup == null && targetGroup == null -> PlatformLocaleRegistry.normalizeTag(sourceCandidate.internalTag)
                ?.equals(preserved, ignoreCase = true) == true
            else -> false
        }
        if (!identityMatches) {
            return MigrationPreviewResult.Blocked(
                "IDENTITY_MISMATCH",
                "Source folder '$sourceQualifier' does not belong to the same platform language group as preserved identity '$preserved' / target '$targetQualifier'; refusing cross-language rename.",
                listOfNotNull(sourceCandidate.internalTag, preserved, targetQualifier),
            )
        }

        // Ambiguous existing internal rows in the same platform group must be explicitly chosen; never guess.
        val groupAliases = PlatformLocaleRegistry.groupAliases(preserved, request.kind, request.profileId)
        val existingGroupKeys = settings.languages.keys.filter { it.lowercase() in groupAliases }
        if (existingGroupKeys.size > 1 && existingGroupKeys.none { it.equals(preserved, ignoreCase = true) }) {
            return MigrationPreviewResult.Blocked("AMBIGUOUS_IDENTITY", "Multiple internal rows belong to this platform group (${existingGroupKeys.joinToString(", ")}); select the one to preserve explicitly.", existingGroupKeys)
        }
        if (existingGroupKeys.size == 1 && existingGroupKeys.none { it.equals(preserved, ignoreCase = true) }) {
            // preserve explicit choice only if it refers to a real existing language or an accepted alias? Never create a new identity accidentally.
            return MigrationPreviewResult.Blocked("IDENTITY_NOT_PRESENT", "Preserved identity '$preserved' is not the existing row '${existingGroupKeys.single()}' for this group.")
        }
        if (!PlatformLocaleRegistry.validateBindingTag(preserved, request.kind, request.profileId)) {
            return MigrationPreviewResult.Blocked("INVALID_IDENTITY", "Preserved identity '$preserved' is not a valid internal/BCP47 tag for this profile.")
        }

        // Duplicate folder/source target and binding conflict detection.
        val conflicts = mutableListOf<String>()
        val targetIdentities = buildSet {
            listOfNotNull(preserved, targetCandidate.internalTag, targetCandidate.bcp47Tag).forEach { tag ->
                PlatformLocaleRegistry.normalizeTag(tag)?.lowercase()?.let { add(it) }
            }
            PlatformLocaleRegistry.groupAliases(preserved, request.kind, request.profileId)
                .mapTo(this) { it.lowercase() }
        }
        Files.list(rootPath).use { stream ->
            for (p in stream) {
                if (!Files.isDirectory(p)) continue
                val name = p.fileName.toString()
                if (!name.startsWith("values-") || name == sourceQualifier) continue
                val siblingResolution = PlatformLocaleRegistry.resolveFolder(
                    name, request.kind, request.profileId, request.resourceRootPath, loadedSettings,
                )
                if (siblingResolution.candidate?.policy == de.aarondietz.localizepipe.model.PlatformLocalePolicyClass.UNSUPPORTED ||
                    (!siblingResolution.syntaxValid && !siblingResolution.approvedLegacyMapping)
                ) continue
                val siblingIdentities = listOfNotNull(
                    siblingResolution.resolvedInternalTag,
                    siblingResolution.parsedBcp47Tag,
                    siblingResolution.candidate?.internalTag,
                    siblingResolution.candidate?.bcp47Tag,
                    siblingResolution.binding?.localeTag,
                ).mapNotNull { PlatformLocaleRegistry.normalizeTag(it)?.lowercase() }.toSet()
                val targetsSame = name == targetQualifier ||
                    siblingResolution.canonicalQualifier == targetQualifier ||
                    siblingResolution.candidate?.qualifier == targetQualifier ||
                    siblingIdentities.any { it in targetIdentities }
                if (targetsSame) conflicts += "Other folder already targets $targetQualifier: $name"
            }
        }
        if (conflicts.isNotEmpty()) return MigrationPreviewResult.Blocked("TARGET_CONFLICT", "Another folder already maps to $targetQualifier; resolve the conflict instead of merging.", conflicts)
        val existingTargetBinding = settings.folderBindings.firstOrNull { it.qualifier.equals(targetQualifier, ignoreCase = true) }
        if (existingTargetBinding != null) return MigrationPreviewResult.Blocked("BINDING_CONFLICT", "A binding already exists for target $targetQualifier (${existingTargetBinding.localeTag}). Resolve it explicitly.")
        val conflictingSourceBinding = settings.folderBindings.firstOrNull {
            it.qualifier.equals(sourceQualifier, ignoreCase = true) || it.localeTag.equals(preserved, ignoreCase = true)
        }
        if (conflictingSourceBinding != null) {
            return MigrationPreviewResult.Blocked(
                "BINDING_CONFLICT",
                "A binding (${conflictingSourceBinding.qualifier} -> ${conflictingSourceBinding.localeTag}) already exists for the source/preserved identity. Remove or explicitly rebind it before migrating so no duplicate/stale binding is left behind.",
                listOf(conflictingSourceBinding.id),
            )
        }

        val operationId = UUID.randomUUID().toString()
        val scopeKey = LocalizePipeSettingsStore.scopeKey(request.resourceRootPath, request.kind)
        val binding = FolderBinding(
            schemaVersion = 1,
            id = PlatformLocaleRegistry.bindingId(scopeKey, targetCandidate.bcp47Tag, targetQualifier),
            platformTag = targetCandidate.bcp47Tag,
            qualifier = targetQualifier,
            localeTag = preserved,
            originOperationId = operationId,
        )
        val sourceFp = folderManifestFingerprint(sourcePath)
        val settingsFp = settingsLanguagesFingerprint(settings.languages)
        val metadataFp = metadataFingerprint(metadataOk.metadata)
        return MigrationPreviewResult.Valid(
            LocaleMigrationPreview(
                resourceRootPath = request.resourceRootPath,
                kind = request.kind,
                profileId = request.profileId,
                sourceQualifier = sourceQualifier,
                targetQualifier = targetQualifier,
                sourcePath = sourcePath.toString(),
                targetPath = targetPath.toString(),
                preservedLocaleTag = preserved,
                binding = binding,
                sourceFingerprint = sourceFp,
                settingsFingerprint = settingsFp,
                metadataFingerprint = metadataFp,
                affectedLanguages = settings.languages.filterKeys { it.equals(preserved, ignoreCase = true) || it.lowercase() in groupAliases },
            ),
        )
    }

    fun migrate(
        request: MigrationRequest,
        faultInjector: ((String) -> Unit)? = null,
    ): LocaleMigrationOutcome {
        val parent = Path.of(request.resourceRootPath.replace('\\', '/')).normalize().parent?.toString() ?: request.resourceRootPath
        return LocaleStorageAtomic.withParentLock(parent) { migrateLocked(request, faultInjector) }
    }

    private fun migrateLocked(
        request: MigrationRequest,
        faultInjector: ((String) -> Unit)?,
    ): LocaleMigrationOutcome {
        val preflight = preview(request)
        if (preflight is MigrationPreviewResult.Blocked) return LocaleMigrationOutcome.Blocked(preflight.code, preflight.message, preflight.conflicts)
        val preview = (preflight as MigrationPreviewResult.Valid).preview
        val journalFile = Path.of(journalPath(request.resourceRootPath, request.kind))
        val journal = LocaleMigrationJournal(
            operationId = preview.binding.originOperationId ?: UUID.randomUUID().toString(),
            scopeKey = LocalizePipeSettingsStore.scopeKey(request.resourceRootPath, request.kind),
            rootRelativePath = LocalizePipeSettingsStore.rootRelativePath(request.resourceRootPath),
            kind = request.kind.name,
            profile = preview.profileId,
            sourceQualifier = preview.sourceQualifier,
            targetQualifier = preview.targetQualifier,
            platformTag = preview.binding.platformTag,
            preservedLocaleTag = preview.preservedLocaleTag,
            sourceFingerprint = preview.sourceFingerprint,
            targetFingerprint = preview.sourceFingerprint,
            bindingFingerprint = PlatformLocaleRegistry.bindingFingerprint(preview.binding),
            settingsFingerprint = preview.settingsFingerprint,
            metadataFingerprint = preview.metadataFingerprint,
            nextStep = "WRITE_BINDING",
            precondition = "source-present-target-absent",
        )
        return try {
            writeJournal(journalFile, journal)
            faultInjector?.invoke("journal-created")
            advanceJournal(request.resourceRootPath, request.kind, preview.profileId, journalFile, journal, faultInjector, recovered = false)
        } catch (e: Throwable) {
            LocaleMigrationOutcome.Blocked("MIGRATION_FAILED", e.message ?: e.javaClass.simpleName)
        }
    }

    fun recover(
        resourceRootPath: String,
        kind: ResourceKind,
        profileId: String? = null,
        faultInjector: ((String) -> Unit)? = null,
    ): RecoveryOutcome {
        val parent = Path.of(resourceRootPath.replace('\\', '/')).normalize().parent?.toString() ?: resourceRootPath
        return LocaleStorageAtomic.withParentLock(parent) { recoverLocked(resourceRootPath, kind, profileId, faultInjector) }
    }

    private fun recoverLocked(
        resourceRootPath: String,
        kind: ResourceKind,
        profileId: String?,
        faultInjector: ((String) -> Unit)?,
    ): RecoveryOutcome {
        val journalFile = Path.of(journalPath(resourceRootPath, kind))
        if (!Files.exists(journalFile)) return RecoveryOutcome.NoJournal
        val journal = try { parseJournal(Files.readString(journalFile, StandardCharsets.UTF_8)) } catch (e: Throwable) {
            return RecoveryOutcome.Diagnostic("CORRUPT_JOURNAL", "Locale migration journal is corrupt/unreadable; retained untouched for operator inspection: ${e.message}")
        } ?: return RecoveryOutcome.Diagnostic("CORRUPT_JOURNAL", "Locale migration journal has invalid/missing fields; retained untouched for operator inspection.")
        val expectedRelative = LocalizePipeSettingsStore.rootRelativePath(resourceRootPath)
        if (journal.kind != kind.name || journal.rootRelativePath != expectedRelative ||
            journal.scopeKey != LocalizePipeSettingsStore.scopeKey(resourceRootPath, kind)
        ) {
            return RecoveryOutcome.Diagnostic("STALE_JOURNAL", "Journal belongs to ${journal.kind}:${journal.rootRelativePath}, not $kind:$expectedRelative; it was not applied to this root.")
        }
        if (profileId != null && journal.profile != profileId) {
            return RecoveryOutcome.Diagnostic("PROFILE_MISMATCH", "Journal profile '${journal.profile}' differs from current profile '$profileId'; retained untouched.")
        }
        return try {
            val outcome = advanceJournal(resourceRootPath, kind, journal.profile, journalFile, journal, faultInjector, recovered = true)
            when (outcome) {
                is LocaleMigrationOutcome.Completed -> RecoveryOutcome.Completed(outcome.operationId, outcome.targetQualifier, outcome.preservedLocaleTag)
                is LocaleMigrationOutcome.Blocked -> RecoveryOutcome.Diagnostic(outcome.code, outcome.message)
            }
        } catch (e: Throwable) {
            RecoveryOutcome.Diagnostic("RECOVERY_FAILED", e.message ?: e.javaClass.simpleName)
        }
    }

    private fun advanceJournal(
        resourceRootPath: String,
        kind: ResourceKind,
        profileId: String,
        journalFile: Path,
        initialJournal: LocaleMigrationJournal,
        faultInjector: ((String) -> Unit)?,
        recovered: Boolean,
    ): LocaleMigrationOutcome {
        var journal = initialJournal
        if (journal.nextStep !in STEPS) return LocaleMigrationOutcome.Blocked("CORRUPT_JOURNAL", "Unknown journal nextStep '${journal.nextStep}'.")
        val rootPath = Path.of(resourceRootPath.replace('\\', '/')).normalize()
        val sourcePath = rootPath.resolve(journal.sourceQualifier)
        val targetPath = rootPath.resolve(journal.targetQualifier)
        val previewBinding = FolderBinding(1, PlatformLocaleRegistry.bindingId(journal.scopeKey, journal.platformTag, journal.targetQualifier), journal.platformTag, journal.targetQualifier, journal.preservedLocaleTag, journal.operationId)
        val expectedBindingFp = PlatformLocaleRegistry.bindingFingerprint(previewBinding)
        if (journal.bindingFingerprint != expectedBindingFp) return LocaleMigrationOutcome.Blocked("CORRUPT_JOURNAL", "Journal binding fingerprint does not match its binding identity.")

        var guard = 0
        while (guard++ < 5) {
            when (journal.nextStep) {
                "WRITE_BINDING" -> {
                    val sourceExists = Files.isDirectory(sourcePath)
                    val targetExists = Files.isDirectory(targetPath)
                    if (!sourceExists && !targetExists) return LocaleMigrationOutcome.Blocked("CONFLICT_BOTH_MISSING", "Neither source nor target folder exists; journal retained.")
                    if (sourceExists && targetExists) return LocaleMigrationOutcome.Blocked("CONFLICT_BOTH_PRESENT", "Both source and target folders exist; journal retained for explicit resolution.")
                    if (sourceExists) {
                        val sourceFp = folderManifestFingerprint(sourcePath)
                        if (sourceFp != journal.sourceFingerprint) return LocaleMigrationOutcome.Blocked("SOURCE_CHANGED", "Source folder contents changed after the migration preview; journal retained.")
                    } else {
                        // one step ahead: target exists, binding should exist
                        if (folderManifestFingerprint(targetPath) != journal.sourceFingerprint) return LocaleMigrationOutcome.Blocked("TARGET_CHANGED", "Target folder contents do not match the journal manifest; conflict.")
                    }
                    val read = LocalizePipeSettingsStore.loadForRoot(resourceRootPath, kind)
                    if (read is SettingsReadResult.Failure) return LocaleMigrationOutcome.Blocked(read.code.name, read.message)
                    val ok = read as SettingsReadResult.Ok
                    val existing = ok.scope.folderBindings.firstOrNull { it.qualifier.equals(journal.targetQualifier, ignoreCase = true) }
                    val bindingMatches = existing != null && PlatformLocaleRegistry.bindingFingerprint(existing) == journal.bindingFingerprint
                    if (existing != null && !bindingMatches) return LocaleMigrationOutcome.Blocked("BINDING_CONFLICT", "Different binding already exists for ${journal.targetQualifier}.")
                    if (settingsLanguagesFingerprint(ok.scope.languages) != journal.settingsFingerprint) return LocaleMigrationOutcome.Blocked("SETTINGS_CHANGED", "Language settings changed after the migration journal was created; conflict.")
                    if (sourceExists) {
                        if (!bindingMatches) {
                            val updated = LocalizePipeSettingsStore.updateRootScope(resourceRootPath, kind, expectedFingerprint = ok.rawFingerprint) { scope ->
                                if (scope.folderBindings.any { it.qualifier.equals(previewBinding.qualifier, ignoreCase = true) && PlatformLocaleRegistry.bindingFingerprint(it) != journal.bindingFingerprint }) {
                                    throw IllegalStateException("Conflicting binding for ${previewBinding.qualifier}")
                                }
                                scope.copy(folderBindings = scope.folderBindings.filterNot { it.id == previewBinding.id } + previewBinding)
                            }
                            if (updated is SettingsWriteResult.Failure) return LocaleMigrationOutcome.Blocked(updated.code.name, updated.message)
                            faultInjector?.invoke("binding-written")
                        }
                        journal = journal.copy(nextStep = "RENAME_FOLDER", precondition = "binding-verified")
                        writeJournal(journalFile, journal)
                        faultInjector?.invoke("journal-rename-step")
                    } else {
                        // target exists source absent: treat as one step ahead after verifying binding
                        if (!bindingMatches) return LocaleMigrationOutcome.Blocked("BINDING_MISSING", "Target folder exists but its matching binding is absent; conflict.")
                        journal = journal.copy(nextStep = "VERIFY", precondition = "one-step-ahead-binding-verified")
                        writeJournal(journalFile, journal)
                    }
                }
                "RENAME_FOLDER" -> {
                    val sourceExists = Files.isDirectory(sourcePath)
                    val targetExists = Files.isDirectory(targetPath)
                    if (sourceExists && targetExists) return LocaleMigrationOutcome.Blocked("CONFLICT_BOTH_PRESENT", "Both source and target folders exist; journal retained for explicit resolution.")
                    if (!sourceExists && !targetExists) return LocaleMigrationOutcome.Blocked("CONFLICT_BOTH_MISSING", "Neither source nor target folder exists; journal retained.")
                    val bindingOk = bindingMatchesCurrent(resourceRootPath, kind, journal)
                    if (!bindingOk) return LocaleMigrationOutcome.Blocked("BINDING_MISSING", "Expected folder binding for ${journal.targetQualifier} is absent; journal retained.")
                    if (sourceExists) {
                        if (folderManifestFingerprint(sourcePath) != journal.sourceFingerprint) return LocaleMigrationOutcome.Blocked("SOURCE_CHANGED", "Source folder contents changed after preview; journal retained.")
                        try {
                            Files.move(sourcePath, targetPath, StandardCopyOption.ATOMIC_MOVE)
                        } catch (_: Throwable) {
                            Files.move(sourcePath, targetPath)
                        }
                        faultInjector?.invoke("folder-renamed")
                    } else {
                        if (folderManifestFingerprint(targetPath) != journal.sourceFingerprint) return LocaleMigrationOutcome.Blocked("TARGET_CHANGED", "Target folder contents do not match expected source contents; conflict.")
                    }
                    journal = journal.copy(nextStep = "VERIFY", precondition = "folder-renamed-verified")
                    writeJournal(journalFile, journal)
                    faultInjector?.invoke("journal-verify-step")
                }
                "VERIFY" -> {
                    val sourceExists = Files.isDirectory(sourcePath)
                    val targetExists = Files.isDirectory(targetPath)
                    if (sourceExists || !targetExists) return LocaleMigrationOutcome.Blocked("VERIFY_FOLDER_STATE", "Expected only target folder '$targetPath' to exist; journal retained.")
                    if (folderManifestFingerprint(targetPath) != journal.sourceFingerprint) return LocaleMigrationOutcome.Blocked("TARGET_CHANGED", "Target folder contents changed after rename; journal retained.")
                    if (!bindingMatchesCurrent(resourceRootPath, kind, journal)) return LocaleMigrationOutcome.Blocked("BINDING_MISSING", "Expected binding is missing during verification.")
                    val settingsRead = LocalizePipeSettingsStore.loadForRoot(resourceRootPath, kind)
                    if (settingsRead is SettingsReadResult.Failure) return LocaleMigrationOutcome.Blocked(settingsRead.code.name, settingsRead.message)
                    val settingsOk = settingsRead as SettingsReadResult.Ok
                    if (settingsLanguagesFingerprint(settingsOk.scope.languages) != journal.settingsFingerprint) return LocaleMigrationOutcome.Blocked("SETTINGS_CHANGED", "Language settings changed during migration; journal retained.")
                    val metadataRead = SourceChangeMetadataStore.loadForRoot(resourceRootPath, kind)
                    if (metadataRead is SourceMetadataReadResult.Failure) return LocaleMigrationOutcome.Blocked(metadataRead.code.name, metadataRead.message)
                    val metadataOk = metadataRead as SourceMetadataReadResult.Ok
                    if (metadataFingerprint(metadataOk.metadata) != journal.metadataFingerprint) return LocaleMigrationOutcome.Blocked("METADATA_CHANGED", "Source hash metadata changed during migration; journal retained.")
                    // Resolve the bound folder through the shared resolver and confirm preserved identity.
                    val verifiedSettings = LocalizePipeSettings(settingsOk.scope.languages, settingsOk.scope.folderBindings, settingsOk.scope.kind, settingsOk.scope.rootRelativePath, settingsOk.document.rootScopes)
                    val resolved = PlatformLocaleRegistry.resolveFolder(journal.targetQualifier, kind, journal.profile, resourceRootPath, verifiedSettings)
                    if (resolved.resolvedInternalTag != journal.preservedLocaleTag || resolved.binding?.id != previewBinding.id) {
                        return LocaleMigrationOutcome.Blocked("IDENTITY_NOT_PRESERVED", "Migrated folder did not resolve to preserved identity '${journal.preservedLocaleTag}'; journal retained.")
                    }
                    if (resolved.issues.any { it.severity == LocaleIssueSeverity.BLOCKING }) {
                        return LocaleMigrationOutcome.Blocked("TARGET_UNRESOLVED", "Migrated folder still has blocking locale issues (${resolved.issues.filter { it.severity == LocaleIssueSeverity.BLOCKING }.joinToString(", ") { it.code.name }}); journal retained.")
                    }
                    Files.deleteIfExists(journalFile)
                    faultInjector?.invoke("journal-deleted")
                    return LocaleMigrationOutcome.Completed(journal.operationId, journal.sourceQualifier, journal.targetQualifier, journal.preservedLocaleTag, recovered)
                }
            }
        }
        return LocaleMigrationOutcome.Blocked("CORRUPT_JOURNAL", "Migration journal could not converge; retained for inspection.")
    }

    private fun bindingMatchesCurrent(resourceRootPath: String, kind: ResourceKind, journal: LocaleMigrationJournal): Boolean {
        val read = LocalizePipeSettingsStore.loadForRoot(resourceRootPath, kind)
        if (read is SettingsReadResult.Failure) return false
        val scope = (read as SettingsReadResult.Ok).scope
        val binding = scope.folderBindings.firstOrNull { it.qualifier.equals(journal.targetQualifier, ignoreCase = true) } ?: return false
        return PlatformLocaleRegistry.bindingFingerprint(binding) == journal.bindingFingerprint
    }

    private fun writeJournal(file: Path, journal: LocaleMigrationJournal) {
        val obj = buildJsonObject {
            put("schemaVersion", JsonPrimitive(journal.schemaVersion))
            put("operationId", JsonPrimitive(journal.operationId))
            put("scopeKey", JsonPrimitive(journal.scopeKey))
            put("rootRelativePath", JsonPrimitive(journal.rootRelativePath))
            put("kind", JsonPrimitive(journal.kind))
            put("profile", JsonPrimitive(journal.profile))
            put("sourceQualifier", JsonPrimitive(journal.sourceQualifier))
            put("targetQualifier", JsonPrimitive(journal.targetQualifier))
            put("platformTag", JsonPrimitive(journal.platformTag))
            put("preservedLocaleTag", JsonPrimitive(journal.preservedLocaleTag))
            put("sourceFingerprint", JsonPrimitive(journal.sourceFingerprint))
            put("targetFingerprint", JsonPrimitive(journal.targetFingerprint))
            put("bindingFingerprint", JsonPrimitive(journal.bindingFingerprint))
            put("settingsFingerprint", JsonPrimitive(journal.settingsFingerprint))
            put("metadataFingerprint", JsonPrimitive(journal.metadataFingerprint))
            put("nextStep", JsonPrimitive(journal.nextStep))
            put("precondition", JsonPrimitive(journal.precondition))
        }
        LocaleStorageAtomic.writeTextAtomic(file.toString(), json.encodeToString(JsonObject.serializer(), obj) + "\n")
    }

    private fun parseJournal(raw: String): LocaleMigrationJournal? {
        val obj = json.parseToJsonElement(raw).jsonObject
        fun req(key: String): String = obj[key]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() } ?: error("missing $key")
        val schema = obj["schemaVersion"]?.jsonPrimitive?.intOrNull ?: error("missing schemaVersion")
        if (schema != 1) return null
        val nextStep = req("nextStep")
        if (nextStep !in STEPS) return null
        return LocaleMigrationJournal(
            schemaVersion = schema,
            operationId = req("operationId"),
            scopeKey = req("scopeKey"),
            rootRelativePath = req("rootRelativePath"),
            kind = req("kind"),
            profile = req("profile"),
            sourceQualifier = req("sourceQualifier"),
            targetQualifier = req("targetQualifier"),
            platformTag = req("platformTag"),
            preservedLocaleTag = req("preservedLocaleTag"),
            sourceFingerprint = req("sourceFingerprint"),
            targetFingerprint = req("targetFingerprint"),
            bindingFingerprint = req("bindingFingerprint"),
            settingsFingerprint = req("settingsFingerprint"),
            metadataFingerprint = req("metadataFingerprint"),
            nextStep = nextStep,
            precondition = obj["precondition"]?.jsonPrimitive?.contentOrNull.orEmpty(),
        )
    }

    fun folderManifestFingerprint(folder: Path): String {
        if (!Files.isDirectory(folder)) return PlatformLocaleRegistry.sha256("missing:$folder")
        val entries = sortedMapOf<String, String>()
        Files.walk(folder).use { stream ->
            stream.filter { Files.isRegularFile(it) }.forEach { file ->
                val relative = folder.relativize(file).toString().replace('\\', '/')
                entries[relative] = PlatformLocaleRegistry.sha256(String(Files.readAllBytes(file), StandardCharsets.UTF_8))
            }
        }
        val canonical = entries.entries.joinToString("\n") { "${it.key}=${it.value}" }
        return PlatformLocaleRegistry.sha256(canonical)
    }

    private fun settingsLanguagesFingerprint(languages: Map<String, LanguageSettings>): String {
        val doc = SettingsDocument(2, mapOf("fingerprint" to RootScopeSettings(ResourceKind.ANDROID_RES, "res", languages, emptyList())))
        return PlatformLocaleRegistry.sha256(LocalizePipeSettingsStore.serializeDocument(doc))
    }

    private fun metadataFingerprint(metadata: SourceChangeMetadata): String {
        val doc = SourceChangeDocument(2, mapOf("fingerprint" to metadata))
        return PlatformLocaleRegistry.sha256(SourceChangeMetadataStore.serializeDocument(doc))
    }
}
