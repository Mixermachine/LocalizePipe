package de.aarondietz.localizepipe.apply

import com.intellij.openapi.command.WriteCommandAction
import com.intellij.openapi.components.service
import com.intellij.openapi.diagnostic.Logger
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.progress.ProcessCanceledException
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.text.StringUtil
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VfsUtil
import com.intellij.psi.PsiManager
import com.intellij.psi.xml.XmlFile
import de.aarondietz.localizepipe.model.LanguageAddTarget
import de.aarondietz.localizepipe.model.LanguageAddRefusal
import de.aarondietz.localizepipe.model.LocaleIssueCode
import de.aarondietz.localizepipe.model.PlatformLocalePolicyClass
import de.aarondietz.localizepipe.model.PlatformLocaleRegistry
import de.aarondietz.localizepipe.model.ProjectLocaleProfiles
import de.aarondietz.localizepipe.model.ResolvedLocaleFolder
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.model.TranslationDeleteTarget
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.scan.SettingsReadResult
import de.aarondietz.localizepipe.scan.SettingsWriteResult
import de.aarondietz.localizepipe.scan.StringsXmlValueExtractor
import de.aarondietz.localizepipe.settings.ProjectScanSettingsService

class TranslationApplier(private val project: Project) {
    private val projectScanSettings = project.service<ProjectScanSettingsService>()
    private val sourceChangeMarkerManager = SourceChangeMarkerManager(project)

    fun apply(
        rows: List<StringEntryRow>,
        onProgress: (processedCount: Int, appliedCount: Int) -> Unit = { _, _ -> },
        shouldCancel: () -> Boolean = { false },
    ): ApplyResult {
        val errors = mutableListOf<String>()
        var appliedCount = 0
        var processedCount = 0
        LOG.info("Apply operation started (rows=${rows.size})")

        WriteCommandAction.writeCommandAction(project)
            .withName("Apply AI XML Localizations")
            .run<Throwable> {
                for (row in rows) {
                    if (shouldCancel()) {
                        throw ProcessCanceledException()
                    }
                    val proposed = row.proposedText
                    if (proposed.isNullOrBlank()) {
                        processedCount++
                        onProgress(processedCount, appliedCount)
                        continue
                    }

                    try {
                        val localeFile = ensureLocaleFile(row)
                        val wasApplied = upsertString(
                            localeFile = localeFile,
                            key = row.key,
                            translatedText = proposed,
                            kind = row.originKind,
                            initialLocalizedText = row.localizedText,
                        )
                        if (wasApplied) {
                            if (projectScanSettings.trackSourceChanges) {
                                sourceChangeMarkerManager.updateHash(
                                    resourceRootPath = row.resourceRootPath,
                                    kind = row.originKind,
                                    localeTag = row.localeTag,
                                    key = row.key,
                                    baseText = row.baseText,
                                    localizePipeContext = row.translationContext,
                                )
                            } else {
                                sourceChangeMarkerManager.removeHash(
                                    resourceRootPath = row.resourceRootPath,
                                    kind = row.originKind,
                                    localeTag = row.localeTag,
                                    key = row.key,
                                )
                            }
                            appliedCount++
                        }
                    } catch (error: Throwable) {
                        LOG.warn("Failed to apply translation for key='${row.key}' locale='${row.localeTag}'", error)
                        errors += "${row.key} (${row.localeTag}): ${error.message}"
                    }
                    processedCount++
                    onProgress(processedCount, appliedCount)
                }
            }

        LOG.info("Apply operation completed (processed=$processedCount, applied=$appliedCount, errors=${errors.size})")
        return ApplyResult(appliedCount = appliedCount, errors = errors)
    }

    fun deleteTranslations(
        target: TranslationDeleteTarget,
        onProgress: (processedCount: Int, deletedCount: Int) -> Unit = { _, _ -> },
        shouldCancel: () -> Boolean = { false },
    ): ApplyResult {
        val errors = mutableListOf<String>()
        var deletedCount = 0
        var processedCount = 0
        LOG.info("Delete operation started (key='${target.key}', locales=${target.localeEntries.size})")

        WriteCommandAction.writeCommandAction(project)
            .withName("Delete Localized String Entries")
            .run<Throwable> {
                for (localeEntry in target.localeEntries) {
                    if (shouldCancel()) {
                        throw ProcessCanceledException()
                    }

                    try {
                        val localeFile = LocalFileSystem.getInstance().findFileByPath(localeEntry.localeFilePath)
                            ?: error("Locale file not found: ${localeEntry.localeFilePath}")
                        val document = FileDocumentManager.getInstance().getDocument(localeFile)
                        val currentText = document?.text ?: VfsUtil.loadText(localeFile)
                        val (updatedText, wasDeleted) = removeStringText(currentText, target.key)
                        if (wasDeleted) {
                            if (document != null) {
                                document.setText(updatedText)
                                FileDocumentManager.getInstance().saveDocument(document)
                            } else {
                                VfsUtil.saveText(localeFile, updatedText)
                            }
                            sourceChangeMarkerManager.removeHash(
                                resourceRootPath = target.resourceRootPath,
                                kind = target.originKind,
                                localeTag = localeEntry.localeTag,
                                key = target.key,
                            )
                            deletedCount++
                        }
                    } catch (error: Throwable) {
                        LOG.warn("Failed to delete key='${target.key}' locale='${localeEntry.localeTag}'", error)
                        errors += "${target.key} (${localeEntry.localeTag}): ${error.message}"
                    }

                    processedCount++
                    onProgress(processedCount, deletedCount)
                }
            }

        LOG.info("Delete operation completed (processed=$processedCount, deleted=$deletedCount, errors=${errors.size})")
        return ApplyResult(appliedCount = deletedCount, errors = errors)
    }

    fun addLanguage(
        localeTag: String,
        targets: List<LanguageAddTarget>,
        initialSettings: LanguageSettings? = null,
        onProgress: (processedCount: Int, createdCount: Int) -> Unit = { _, _ -> },
        shouldCancel: () -> Boolean = { false },
    ): AddLanguageResult {
        val errors = mutableListOf<String>()
        var createdCount = 0
        var skippedCount = 0
        var processedCount = 0
        val resolvedTags = linkedMapOf<String, String>()

        val normalizedInput = PlatformLocaleRegistry.normalizeTag(localeTag)
        if (normalizedInput == null) {
            return AddLanguageResult(0, 0, listOf("Locale tag must not be empty"))
        }

        data class PreparedTarget(
            val target: LanguageAddTarget,
            val profileId: String,
            val internalTag: String,
            val platformTag: String,
            val qualifier: String,
            val settingsRead: SettingsReadResult.Ok,
        )

        // Preflight ALL targets before the first VFS/settings write.
        val prepared = mutableListOf<PreparedTarget>()
        for (target in targets) {
            val kind = target.originKind
            val profileId = ProjectLocaleProfiles.forProject(project, kind)
            if (profileId == null) {
                errors += "${target.resourceRootPath}: UNKNOWN_PROFILE — the project's $kind profile is unknown or outside the supported range."
                continue
            }
            val internalTag = PlatformLocaleRegistry.freshInternalTag(normalizedInput, kind, profileId) ?: normalizedInput
            val candidate = PlatformLocaleRegistry.canonicalCandidate(internalTag, kind, profileId)
                ?: PlatformLocaleRegistry.classifyArbitraryTag(internalTag, kind, profileId)
            val refusal = PlatformLocaleRegistry.addRefusal(candidate, profileId)
            if (refusal != null) {
                errors += "${target.resourceRootPath}: ${refusal.message}"
                continue
            }
            val settingsRead = LocalizePipeSettingsStore.loadForRoot(target.resourceRootPath, kind)
            if (settingsRead is SettingsReadResult.Failure) {
                errors += "${target.resourceRootPath}: ${settingsRead.code.name} — ${settingsRead.message}"
                continue
            }
            val okRead = settingsRead as SettingsReadResult.Ok
            val root = LocalFileSystem.getInstance().findFileByPath(target.resourceRootPath)
            if (root == null) {
                errors += "${target.resourceRootPath}: Resource root not found"
                continue
            }
            val targetQualifier = candidate!!.qualifier
            val targetPlatformTag = candidate.bcp47Tag
            val scopeSettings = LocalizePipeSettings(okRead.scope.languages, okRead.scope.folderBindings, okRead.scope.kind, okRead.scope.rootRelativePath, okRead.document.rootScopes)
            var conflict: String? = null
            val existingFolderNames = root.children.filter { it.isDirectory && it.name.startsWith("values") }.map { it.name }
            if (existingFolderNames.any { it == targetQualifier }) {
                conflict = "Folder '$targetQualifier' already exists in ${target.resourceRootPath}."
            }
            if (conflict == null) {
                val conflictingBinding = okRead.scope.folderBindings.firstOrNull { binding ->
                    binding.qualifier.equals(targetQualifier, ignoreCase = true) || binding.localeTag.equals(internalTag, ignoreCase = true)
                }
                if (conflictingBinding != null && (!conflictingBinding.qualifier.equals(targetQualifier, ignoreCase = true) || !conflictingBinding.localeTag.equals(internalTag, ignoreCase = true))) {
                    conflict = "A folder binding already maps '${conflictingBinding.qualifier}' to '${conflictingBinding.localeTag}'; resolve it explicitly before adding '$targetQualifier'."
                }
            }
            if (conflict == null) {
                for (folderName in existingFolderNames) {
                    if (folderName == "values") continue
                    val existingResolution = PlatformLocaleRegistry.resolveFolder(folderName, kind, profileId, target.resourceRootPath, scopeSettings)
                    if (existingResolution.candidate?.policy == de.aarondietz.localizepipe.model.PlatformLocalePolicyClass.UNSUPPORTED ||
                        (!existingResolution.syntaxValid && !existingResolution.approvedLegacyMapping)
                    ) continue
                    if (existingResolution.canonicalQualifier == targetQualifier || existingResolution.folderName == targetQualifier) {
                        conflict = "Folder '$folderName' already maps to platform target '$targetQualifier' for profile $profileId; migrate or resolve the existing folder instead of adding a duplicate."
                        break
                    }
                    if (existingResolution.issues.any { it.code == LocaleIssueCode.UNBOUND_FOLDER || it.code == LocaleIssueCode.CONFLICT }) {
                        conflict = "Existing folders in ${target.resourceRootPath} have an unresolved locale conflict; resolve it before adding another language."
                        break
                    }
                }
            }
            if (conflict != null) {
                errors += "${target.resourceRootPath}: $conflict"
                continue
            }
            prepared += PreparedTarget(target, profileId, internalTag, targetPlatformTag, targetQualifier, okRead)
        }
        if (errors.isNotEmpty()) {
            LOG.info("Add language preflight refused (locale=$normalizedInput, errors=${errors.size})")
            return AddLanguageResult(createdCount = 0, skippedCount = 0, errors = errors)
        }

        LOG.info("Add language operation started (locale=$normalizedInput, targets=${targets.size})")

        WriteCommandAction.writeCommandAction(project)
            .withName("Add Translation Language")
            .run<Throwable> {
                for (item in prepared) {
                    if (shouldCancel()) throw ProcessCanceledException()
                    try {
                        val root = LocalFileSystem.getInstance().findFileByPath(item.target.resourceRootPath)
                            ?: error("Resource root not found: ${item.target.resourceRootPath}")
                        val folderName = item.qualifier
                        val localeFolder = root.findChild(folderName) ?: root.createChildDirectory(this, folderName)
                        val localeFile = localeFolder.findChild("strings.xml")
                        if (localeFile == null) {
                            val createdFile = localeFolder.createChildData(this, "strings.xml")
                            VfsUtil.saveText(createdFile, "<resources>\n</resources>\n")
                            createdCount++
                        } else {
                            if (localeFile.length == 0L) VfsUtil.saveText(localeFile, "<resources>\n</resources>\n")
                            skippedCount++
                        }
                        resolvedTags[item.target.resourceRootPath] = item.internalTag
                        applyBindingAndInitialSettings(
                            resourceRootPath = item.target.resourceRootPath,
                            kind = item.target.originKind,
                            localeTag = item.internalTag,
                            platformTag = item.platformTag,
                            qualifier = item.qualifier,
                            initialSettings = initialSettings,
                        )
                    } catch (error: Throwable) {
                        LOG.warn("Failed to add locale='$normalizedInput' in resource root='${item.target.resourceRootPath}'", error)
                        errors += "${item.target.resourceRootPath}: ${error.message}"
                    }
                    processedCount++
                    onProgress(processedCount, createdCount)
                }
            }

        LOG.info("Add language operation completed (processed=$processedCount, created=$createdCount, skipped=$skippedCount, errors=${errors.size})")
        return AddLanguageResult(createdCount = createdCount, skippedCount = skippedCount, errors = errors, resolvedInternalTags = resolvedTags)
    }

    private fun applyBindingAndInitialSettings(
        resourceRootPath: String,
        kind: ResourceKind,
        localeTag: String,
        platformTag: String,
        qualifier: String,
        initialSettings: LanguageSettings?,
    ) {
        val scopeKey = LocalizePipeSettingsStore.scopeKey(kind, LocalizePipeSettingsStore.rootRelativePath(resourceRootPath))
        val deterministicBinding = de.aarondietz.localizepipe.model.FolderBinding(
            schemaVersion = 1,
            id = PlatformLocaleRegistry.bindingId(scopeKey, platformTag, qualifier),
            platformTag = platformTag,
            qualifier = qualifier,
            localeTag = localeTag,
            originOperationId = "add-language",
        )
        val result = LocalizePipeSettingsStore.updateRootScope(resourceRootPath, kind) { scope ->
            val languages = if (initialSettings != null) {
                mergeInitialLanguageSettings(
                    LocalizePipeSettings(scope.languages, scope.folderBindings, scope.kind, scope.rootRelativePath),
                    localeTag,
                    initialSettings,
                ).languages
            } else {
                scope.languages
            }
            val bindings = if (scope.folderBindings.any { it.qualifier.equals(qualifier, ignoreCase = true) }) {
                scope.folderBindings
            } else {
                scope.folderBindings + deterministicBinding
            }
            scope.copy(languages = languages, folderBindings = bindings)
        }
        if (result is SettingsWriteResult.Failure) error("${result.code}: ${result.message}")
    }

    private fun findSiblingLocaleConflict(
        row: StringEntryRow,
        folderName: String,
        profileId: String?,
        settings: LocalizePipeSettings,
        selected: ResolvedLocaleFolder,
        selectedIdentity: String,
    ): String? {
        val root = LocalFileSystem.getInstance().findFileByPath(row.resourceRootPath) ?: return null
        val selectedCanonical = selected.canonicalQualifier
        for (child in root.children) {
            if (!child.isDirectory || child.name == folderName || child.name == "values" || !child.name.startsWith("values-")) continue
            if (child.findChild("strings.xml") == null) continue
            val sibling = PlatformLocaleRegistry.resolveFolder(child.name, row.originKind, profileId, row.resourceRootPath, settings)
            if (sibling.candidate?.policy == PlatformLocalePolicyClass.UNSUPPORTED ||
                (!sibling.syntaxValid && !sibling.approvedLegacyMapping)
            ) continue
            val siblingIdentity = sibling.resolvedInternalTag ?: sibling.parsedBcp47Tag
            if (siblingIdentity != null && siblingIdentity.equals(selectedIdentity, ignoreCase = true)) {
                return "Folder '$folderName' and sibling '${child.name}' both resolve to preserved internal identity '$selectedIdentity'; resolve the duplicate before applying translations."
            }
            if (selectedCanonical != null && sibling.canonicalQualifier != null && selectedCanonical.equals(sibling.canonicalQualifier, ignoreCase = true)) {
                return "Folder '$folderName' and sibling '${child.name}' both map to canonical target '$selectedCanonical'; resolve the duplicate before applying translations."
            }
        }
        return null
    }

    private fun ensureLocaleFile(row: StringEntryRow): com.intellij.openapi.vfs.VirtualFile {
        val preservedIdentity = row.internalLocaleTag.ifBlank { row.localeTag }.trim()
        if (preservedIdentity.isEmpty()) {
            error("IDENTITY_MISMATCH: row has no preserved internal locale identity; refusing write.")
        }
        if (!row.localeTag.trim().equals(preservedIdentity, ignoreCase = true)) {
            error("IDENTITY_MISMATCH: row localeTag '${row.localeTag}' differs from preserved internal locale identity '$preservedIdentity'; rescan/repair the row before applying.")
        }
        if (row.localeFilePath != null) {
            val normalizedRootPath = runCatching { java.nio.file.Path.of(row.resourceRootPath.replace('\\', '/')).toAbsolutePath().normalize() }.getOrNull()
                ?: error("IDENTITY_MISMATCH: row resourceRootPath '${row.resourceRootPath}' is not a valid path; refusing write.")
            val normalizedLocalePath = runCatching { java.nio.file.Path.of(row.localeFilePath.replace('\\', '/')).toAbsolutePath().normalize() }.getOrNull()
                ?: error("IDENTITY_MISMATCH: row localeFilePath '${row.localeFilePath}' is not a valid path; refusing write.")
            val normalizedLocalePathText = normalizedLocalePath.toString().replace('\\', '/')
            val normalizedRootPathText = normalizedRootPath.toString().replace('\\', '/')
            val localeFolderPath = normalizedLocalePath.parent
            val localeFolderName = localeFolderPath?.fileName?.toString().orEmpty()
            val directChildFolder = localeFolderPath?.parent != null && localeFolderPath.parent == normalizedRootPath
            if (!normalizedLocalePath.startsWith(normalizedRootPath) || !directChildFolder ||
                !localeFolderName.startsWith("values-") || localeFolderName == "values" ||
                normalizedLocalePath.fileName?.toString() != "strings.xml"
            ) {
                error("IDENTITY_MISMATCH: row localeFilePath '${row.localeFilePath}' does not belong to resourceRootPath '${row.resourceRootPath}' for a locale folder; refusing write.")
            }
            if (row.localeQualifierRaw.isNotBlank() &&
                !localeFolderName.removePrefix("values-").equals(row.localeQualifierRaw, ignoreCase = true)
            ) {
                error("IDENTITY_MISMATCH: row localeFilePath '$normalizedLocalePathText' qualifier '$localeFolderName' disagrees with row qualifier '${row.localeQualifierRaw}'; refusing write.")
            }
            val classified = de.aarondietz.localizepipe.scan.ResourcePathClassifier.classify(normalizedLocalePathText)
            if (classified != null && (
                    classified.kind != row.originKind ||
                        classified.resourceRootPath.replace('\\', '/') != normalizedRootPathText ||
                        classified.folderName != localeFolderName
                    )
            ) {
                error("IDENTITY_MISMATCH: row localeFilePath '$normalizedLocalePathText' kind/root differs from row ${row.originKind} / '$normalizedRootPathText'; refusing write.")
            }
            val file = LocalFileSystem.getInstance().findFileByPath(row.localeFilePath)
                ?: error("Locale file not found: ${row.localeFilePath}")
            val folderName = file.parent?.name ?: "values-${row.localeQualifierRaw}".removeSuffix("-")
            val profileId = ProjectLocaleProfiles.forProject(project, row.originKind)
            val settingsRead = LocalizePipeSettingsStore.loadForRoot(row.resourceRootPath, row.originKind)
            if (settingsRead is SettingsReadResult.Failure) {
                error("Settings persistence error ${settingsRead.code.name} while verifying '$folderName': ${settingsRead.message}")
            }
            val settingsOk = settingsRead as SettingsReadResult.Ok
            val settings = LocalizePipeSettings(
                settingsOk.scope.languages, settingsOk.scope.folderBindings, settingsOk.scope.kind,
                settingsOk.scope.rootRelativePath, settingsOk.document.rootScopes,
            )
            val resolution = PlatformLocaleRegistry.resolveFolder(folderName, row.originKind, profileId, row.resourceRootPath, settings)
            if (profileId == null) {
                // UNKNOWN_PROFILE: existing syntax-valid folders stay operable/translatable with a
                // warning, without guessing a profile or creating/rebinding/renaming anything.
                if (!resolution.parsedSyntaxValid) {
                    error("UNKNOWN_PROFILE: cannot establish valid syntax for existing folder '$folderName' in ${row.resourceRootPath}; refusing write.")
                }
                val bindingConflict = resolution.issues.firstOrNull {
                    it.code in setOf(LocaleIssueCode.BINDING_INVALID, LocaleIssueCode.CONFLICT, LocaleIssueCode.UNBOUND_FOLDER)
                }
                if (bindingConflict != null) {
                    error("${bindingConflict.code.name}: binding/identity conflict for folder '$folderName' under unknown profile: ${bindingConflict.message}; refusing write.")
                }
                val resolvedTag = resolution.resolvedInternalTag
                    ?: error("UNKNOWN_PROFILE: cannot establish existing identity for folder '$folderName'; refusing write.")
                if (!resolvedTag.equals(preservedIdentity, ignoreCase = true)) {
                    error("IDENTITY_MISMATCH: folder '$folderName' resolves to '$resolvedTag' under unknown profile, but row preserved identity is '$preservedIdentity'; refusing write.")
                }
                val binding = resolution.binding
                if (binding != null) {
                    if (!PlatformLocaleRegistry.unknownProfileBindingPlatformMatches(
                            resolution.parsedBcp47Tag, binding.platformTag, row.originKind,
                        )
                    ) {
                        error("IDENTITY_MISMATCH: folder '$folderName' binding platform tag '${binding.platformTag}' does not agree with parsed folder tag '${resolution.parsedBcp47Tag}', refusing write.")
                    }
                    if (!binding.localeTag.equals(preservedIdentity, ignoreCase = true)) {
                        error("IDENTITY_MISMATCH: folder '$folderName' binding references '${binding.localeTag}', but row preserved identity is '$preservedIdentity'; refusing write.")
                    }
                }
                val siblingConflict = findSiblingLocaleConflict(row, folderName, profileId, settings, resolution, resolvedTag)
                if (siblingConflict != null) error("CONFLICT: $siblingConflict")
                return file
            }
            // Truth table: existing syntax-valid folders stay operable/translatable even when
            // they carry runtime/Play/legacy warnings. Only structural ambiguity, invalid syntax
            // or binding/identity conflicts block edits to an existing file.
            val blocking = resolution.issues.filter {
                it.code in setOf(
                    LocaleIssueCode.SYNTAX_INVALID, LocaleIssueCode.UNKNOWN_TAG,
                    LocaleIssueCode.UNBOUND_FOLDER, LocaleIssueCode.CONFLICT,
                    LocaleIssueCode.BINDING_INVALID, LocaleIssueCode.STALE_BINDING,
                )
            }
            val approvedLegacySource = resolution.approvedLegacyMapping &&
                resolution.candidate?.policy == PlatformLocalePolicyClass.LEGACY_NEEDS_MIGRATION &&
                resolution.candidate?.qualifier == folderName
            if (blocking.isNotEmpty() || resolution.candidate == null || (!resolution.syntaxValid && !approvedLegacySource)) {
                val message = blocking.firstOrNull()?.message ?: "Folder '$folderName' is not valid locale syntax for ${row.originKind}."
                error("Migrate or resolve locale folder '$folderName' before applying translations: $message")
            }
            if (resolution.candidate!!.policy == de.aarondietz.localizepipe.model.PlatformLocalePolicyClass.UNSUPPORTED) {
                error("Locale folder '$folderName' is unsupported for profile $profileId; migrate it first.")
            }
            val resolvedTag = resolution.resolvedInternalTag
                ?: error("IDENTITY_MISMATCH: folder '$folderName' has no established identity for profile $profileId; refusing write.")
            if (!resolvedTag.equals(preservedIdentity, ignoreCase = true)) {
                error("IDENTITY_MISMATCH: folder '$folderName' resolves to '$resolvedTag', but stale row preserved identity is '$preservedIdentity'; rebind or rescan before applying.")
            }
            val binding = resolution.binding
            if (binding != null && !binding.localeTag.equals(preservedIdentity, ignoreCase = true)) {
                error("IDENTITY_MISMATCH: folder '$folderName' binding references '${binding.localeTag}', but row preserved identity is '$preservedIdentity'; rebind explicitly before applying.")
            }
            val siblingConflict = findSiblingLocaleConflict(row, folderName, profileId, settings, resolution, resolvedTag)
            if (siblingConflict != null) error("CONFLICT: $siblingConflict")
            return file
        } else {
            val root = LocalFileSystem.getInstance().findFileByPath(row.resourceRootPath)
                ?: error("Resource root not found: ${row.resourceRootPath}")
            val profileId = ProjectLocaleProfiles.forProject(project, row.originKind)
                ?: error("UNKNOWN_PROFILE for ${row.originKind}")
            val candidate = PlatformLocaleRegistry.canonicalCandidate(preservedIdentity, row.originKind, profileId)
                ?: PlatformLocaleRegistry.classifyArbitraryTag(preservedIdentity, row.originKind, profileId)
                ?: error("No canonical locale folder exists for '$preservedIdentity' on ${row.originKind}/$profileId")
            val refusal: LanguageAddRefusal? = PlatformLocaleRegistry.addRefusal(candidate, profileId)
            if (refusal != null) error(refusal.message)
            val folderName = candidate.qualifier
            val settingsRead = LocalizePipeSettingsStore.loadForRoot(row.resourceRootPath, row.originKind)
            if (settingsRead is SettingsReadResult.Failure) {
                error("Settings persistence error ${settingsRead.code.name} before creating '$folderName': ${settingsRead.message}")
            }
            val settingsOk = settingsRead as SettingsReadResult.Ok
            val settings = LocalizePipeSettings(
                settingsOk.scope.languages, settingsOk.scope.folderBindings, settingsOk.scope.kind,
                settingsOk.scope.rootRelativePath, settingsOk.document.rootScopes,
            )
            val normalizedIdentity = preservedIdentity.trim().replace('_', '-').lowercase()
            val groupAliases = PlatformLocaleRegistry.groupAliases(preservedIdentity, row.originKind, profileId)
                .map { it.trim().replace('_', '-').lowercase() }
                .toSet() + normalizedIdentity
            val conflictingLanguageKeys = settings.languages.keys.filter { key ->
                !key.equals(preservedIdentity, ignoreCase = true) &&
                    key.trim().replace('_', '-').lowercase() in groupAliases
            }
            if (conflictingLanguageKeys.isNotEmpty()) {
                error("CONFLICT: preserved identity '$preservedIdentity' conflicts with existing settings row(s) ${conflictingLanguageKeys.joinToString(", ") { "'$it'" }} before creating '$folderName'.")
            }
            val conflictingQualifierBindings = settings.folderBindings.filter { binding ->
                binding.qualifier.equals(folderName, ignoreCase = true) && (
                    !binding.localeTag.equals(preservedIdentity, ignoreCase = true) ||
                        !binding.platformTag.equals(candidate.bcp47Tag, ignoreCase = true)
                    )
            }
            if (conflictingQualifierBindings.isNotEmpty()) {
                val b = conflictingQualifierBindings.first()
                error("CONFLICT: folder '$folderName' already has conflicting binding '${b.qualifier}' -> '${b.localeTag}' (${b.platformTag}); resolve or explicitly remove it before applying.")
            }
            val conflictingIdentityBindings = settings.folderBindings.filter { binding ->
                !binding.qualifier.equals(folderName, ignoreCase = true) && (
                    binding.localeTag.equals(preservedIdentity, ignoreCase = true) ||
                        binding.localeTag.trim().replace('_', '-').lowercase() in groupAliases
                    )
            }
            if (conflictingIdentityBindings.isNotEmpty()) {
                val b = conflictingIdentityBindings.first()
                error("CONFLICT: preserved identity '$preservedIdentity' is already bound to another folder '${b.qualifier}' -> '${b.localeTag}'; resolve the binding conflict before creating '$folderName'.")
            }
            val existingChildren = root.children.filter { it.isDirectory && it.name.startsWith("values") && it.name != "values" }
            for (child in existingChildren) {
                if (child.name != folderName) {
                    val resolution = PlatformLocaleRegistry.resolveFolder(child.name, row.originKind, profileId, row.resourceRootPath, settings)
                    if (resolution.candidate?.policy == PlatformLocalePolicyClass.UNSUPPORTED ||
                        (!resolution.syntaxValid && !resolution.approvedLegacyMapping)
                    ) continue
                    val childIdentity = resolution.resolvedInternalTag ?: resolution.parsedBcp47Tag
                    if (resolution.canonicalQualifier == folderName) {
                        error("Cannot create duplicate folder '$folderName': existing folder '${child.name}' already maps to the same platform locale. Migrate/resolve it first.")
                    }
                    val childNormalized = childIdentity?.trim()?.replace('_', '-')?.lowercase()
                    if (childIdentity != null && (
                            childIdentity.equals(candidate.internalTag, ignoreCase = true) ||
                                childIdentity.equals(preservedIdentity, ignoreCase = true) ||
                                (childNormalized != null && childNormalized in groupAliases)
                            )
                    ) {
                        error("Cannot create duplicate folder '$folderName': existing folder '${child.name}' already resolves to preserved identity '$preservedIdentity'. Migrate/resolve it first.")
                    }
                }
            }
            var createdFolder = false
            var createdFile = false
            try {
                val localeFolder = root.findChild(folderName) ?: root.createChildDirectory(this, folderName).also { createdFolder = true }
                val localeFile = localeFolder.findChild("strings.xml") ?: localeFolder.createChildData(this, "strings.xml").also { createdFile = true }
                val bindingResult = LocalizePipeSettingsStore.updateRootScope(row.resourceRootPath, row.originKind) { scope ->
                    val updatedLanguages = if (scope.languages.keys.any { it.equals(preservedIdentity, ignoreCase = true) }) {
                        scope.languages
                    } else {
                        scope.languages + mapOf(preservedIdentity to LanguageSettings())
                    }
                    val bindings = PlatformLocaleRegistry.ensureCanonicalBindings(
                        resourceRootPath = row.resourceRootPath,
                        kind = row.originKind,
                        profileId = profileId,
                        languages = updatedLanguages,
                        existingBindings = scope.folderBindings,
                    )
                    val confirmed = bindings.any { binding ->
                        binding.qualifier.equals(folderName, ignoreCase = true) &&
                            binding.localeTag.equals(preservedIdentity, ignoreCase = true) &&
                            binding.platformTag.equals(candidate.bcp47Tag, ignoreCase = true)
                    }
                    if (!confirmed) {
                        throw IllegalStateException("Canonical folder '$folderName' could not be bound unambiguously to preserved identity '$preservedIdentity'; refusing to leave unbound/conflicting folder files behind.")
                    }
                    scope.copy(languages = updatedLanguages, folderBindings = bindings)
                }
                if (bindingResult is SettingsWriteResult.Failure) {
                    error("Cannot bind canonical folder '$folderName': ${bindingResult.code} ${bindingResult.message}")
                }
                return localeFile
            } catch (error: Throwable) {
                runCatching { if (createdFile) root.findChild(folderName)?.findChild("strings.xml")?.delete(this) }
                runCatching { if (createdFolder) root.findChild(folderName)?.delete(this) }
                throw error
            }
        }
    }

    private fun upsertString(
        localeFile: com.intellij.openapi.vfs.VirtualFile,
        key: String,
        translatedText: String,
        kind: ResourceKind,
        initialLocalizedText: String? = null,
    ): Boolean {
        val normalizedText = normalizeForWrite(translatedText, kind)
        val psiManager = PsiManager.getInstance(project)
        var xmlFile = psiManager.findFile(localeFile) as? XmlFile

        val documentManager = FileDocumentManager.getInstance()
        val document = documentManager.getDocument(localeFile)
        val initialText = document?.text ?: (if (localeFile.exists() && localeFile.length > 0) VfsUtil.loadText(localeFile) else "<resources>\n</resources>\n")

        if (xmlFile?.rootTag == null && !initialText.contains("<resources")) {
            val emptyXml = "<resources>\n</resources>\n"
            if (document != null) {
                document.setText(emptyXml)
                FileDocumentManager.getInstance().saveDocument(document)
            } else {
                VfsUtil.saveText(localeFile, emptyXml)
            }
            localeFile.refresh(false, false)
            xmlFile = psiManager.findFile(localeFile) as? XmlFile
        }

        val currentText = document?.text ?: (if (localeFile.exists() && localeFile.length > 0) VfsUtil.loadText(localeFile) else "<resources>\n</resources>\n")

        // Read before write check: If user edited key in the file while job was running, do not overwrite user edit.
        val existingEntries = StringsXmlValueExtractor.extract(currentText)
        val currentFileValue = existingEntries[key]
        if (currentFileValue != null && currentFileValue.isNotBlank() && currentFileValue != initialLocalizedText) {
            LOG.info("Skipping write for key '$key' in ${localeFile.name} because it was edited in file (current: '$currentFileValue', initial: '$initialLocalizedText')")
            return false
        }

        val updatedText = upsertStringText(currentText = currentText, key = key, translatedText = normalizedText)
        if (document != null) {
            document.setText(updatedText)
            FileDocumentManager.getInstance().saveDocument(document)
        } else {
            VfsUtil.saveText(localeFile, updatedText)
        }
        return true
    }

    internal companion object {
        internal fun mergeInitialLanguageSettings(
            existingSettings: LocalizePipeSettings,
            localeTag: String,
            initialSettings: LanguageSettings,
        ): LocalizePipeSettings {
            val updatedLanguages = existingSettings.languages.toMutableMap()
            val existing = updatedLanguages[localeTag]
            val initialInstructions = initialSettings.instructions?.trim()?.takeIf { it.isNotEmpty() }
            updatedLanguages[localeTag] = if (existing != null) {
                existing.copy(
                    translationLocaleTag = initialSettings.translationLocaleTag ?: existing.translationLocaleTag,
                    instructions = if (initialInstructions != null) initialInstructions else existing.instructions,
                    instructionsProvenance = if (initialInstructions != null) {
                        initialSettings.instructionsProvenance
                    } else {
                        existing.instructionsProvenance
                    },
                    instructionMode = if (initialInstructions != null) initialSettings.instructionMode else existing.instructionMode,
                    disabled = initialSettings.disabled || existing.disabled,
                )
            } else if (initialInstructions == null) {
                initialSettings.copy(instructions = null, instructionsProvenance = null)
            } else {
                initialSettings.copy(instructions = initialInstructions)
            }
            return LocalizePipeSettings(languages = updatedLanguages)
        }

        internal fun normalizeForWrite(translatedText: String, kind: ResourceKind): String {
            val xmlUnescaped = StringUtil.unescapeXmlEntities(translatedText).trimEnd('\r', '\n')
            val xmlSanitized = normalizeProblematicWhitespace(stripInvalidXmlChars(xmlUnescaped))
            return when (kind) {
                ResourceKind.ANDROID_RES -> normalizeAndroidString(xmlSanitized)
                ResourceKind.COMPOSE_RESOURCES -> xmlSanitized
            }
        }

        // Normalizes to safe Android resources string escapes so aapt2 parsing remains valid.
        private fun normalizeAndroidString(input: String): String {
            if (input.isEmpty()) {
                return input
            }

            val withNewlineEscapes = input.replace("\r\n", "\\n").replace("\n", "\\n")

            val sanitizedEscapes = StringBuilder(withNewlineEscapes.length + 8)
            var index = 0
            while (index < withNewlineEscapes.length) {
                val ch = withNewlineEscapes[index]
                if (ch == '\\') {
                    if (index == withNewlineEscapes.lastIndex) {
                        sanitizedEscapes.append("\\\\")
                        index++
                        continue
                    }
                    val next = withNewlineEscapes[index + 1]
                    val keepAsEscape = when (next) {
                        'n', 't', 'r', '\'', '"', '@', '?', '\\' -> true
                        'u' -> index + 5 < withNewlineEscapes.length && withNewlineEscapes.substring(index + 2, index + 6).all { it.isHexDigit() }
                        else -> false
                    }
                    if (keepAsEscape) {
                        sanitizedEscapes.append('\\').append(next)
                        index += 2
                        continue
                    }
                    sanitizedEscapes.append("\\\\")
                    index++
                    continue
                }
                sanitizedEscapes.append(ch)
                index++
            }

            val escapedApostrophes = StringBuilder(sanitizedEscapes.length + 4)
            for (i in sanitizedEscapes.indices) {
                val current = sanitizedEscapes[i]
                if (current == '\'' && (i == 0 || sanitizedEscapes[i - 1] != '\\')) {
                    escapedApostrophes.append('\\')
                }
                escapedApostrophes.append(current)
            }

            return when {
                escapedApostrophes.isEmpty() -> ""
                escapedApostrophes[0] == '@' || escapedApostrophes[0] == '?' -> "\\$escapedApostrophes"
                else -> escapedApostrophes.toString()
            }
        }

        private fun Char.isHexDigit(): Boolean {
            return this in '0'..'9' || this in 'a'..'f' || this in 'A'..'F'
        }

        internal fun upsertStringText(
            currentText: String,
            key: String,
            translatedText: String,
        ): String {
            val escapedKey = StringUtil.escapeXmlEntities(key)
            val escapedValue = escapeXmlTextNode(translatedText)
            val existingTagPattern = Regex(
                pattern = """<string(\s+[^>]*?\bname\s*=\s*"${Regex.escape(escapedKey)}"[^>]*)>.*?</string>""",
                options = setOf(RegexOption.DOT_MATCHES_ALL),
            )

            val existingTagMatch = existingTagPattern.find(currentText)
            if (existingTagMatch != null) {
                val replacement = "<string${existingTagMatch.groupValues[1]}>$escapedValue</string>"
                return currentText.replaceRange(existingTagMatch.range, replacement)
            }

            val closingTagIndex = currentText.lastIndexOf("</resources>")
            val insert = "    <string name=\"$escapedKey\">$escapedValue</string>\n"

            return if (closingTagIndex >= 0) {
                val prefix = currentText.substring(0, closingTagIndex)
                buildString {
                    append(prefix)
                    if (!prefix.endsWith('\n')) {
                        append('\n')
                    }
                    append(insert)
                    append(currentText.substring(closingTagIndex))
                }
            } else {
                "<resources>\n$insert</resources>\n"
            }
        }

        internal fun removeStringText(currentText: String, key: String): Pair<String, Boolean> {
            val escapedKey = StringUtil.escapeXmlEntities(key)
            val existingTagPattern = Regex(
                pattern = """<string(\s+[^>]*?\bname\s*=\s*"${Regex.escape(escapedKey)}"[^>]*)>.*?</string>\s*\r?\n?""",
                options = setOf(RegexOption.DOT_MATCHES_ALL),
            )
            val existingTagMatch = existingTagPattern.find(currentText) ?: return currentText to false
            return currentText.removeRange(existingTagMatch.range) to true
        }

        // In XML text nodes we only need to escape &, <, and >.
        // Keep quotes/apostrophes literal to avoid noisy entities in generated resources.
        private fun escapeXmlTextNode(value: String): String {
            if (value.isEmpty()) {
                return value
            }
            val out = StringBuilder(value.length + 8)
            for (ch in value) {
                when (ch) {
                    '&' -> out.append("&amp;")
                    '<' -> out.append("&lt;")
                    '>' -> out.append("&gt;")
                    else -> out.append(ch)
                }
            }
            return out.toString()
        }

        private fun stripInvalidXmlChars(value: String): String {
            if (value.isEmpty()) {
                return value
            }
            val out = StringBuilder(value.length)
            var index = 0
            while (index < value.length) {
                val codePoint = Character.codePointAt(value, index)
                val isAllowed = codePoint == 0x9 ||
                        codePoint == 0xA ||
                        codePoint == 0xD ||
                        codePoint in 0x20..0xD7FF ||
                        codePoint in 0xE000..0xFFFD ||
                        codePoint in 0x10000..0x10FFFF
                if (isAllowed) {
                    out.appendCodePoint(codePoint)
                }
                index += Character.charCount(codePoint)
            }
            return out.toString()
        }

        private fun normalizeProblematicWhitespace(value: String): String {
            if (value.isEmpty()) {
                return value
            }
            val out = StringBuilder(value.length)
            var index = 0
            while (index < value.length) {
                val codePoint = Character.codePointAt(value, index)
                when (codePoint) {
                    0x00A0, // NO-BREAK SPACE
                    0x202F, // NARROW NO-BREAK SPACE
                    0x2007, // FIGURE SPACE
                    -> out.append(' ')
                    0x2060, // WORD JOINER
                    0xFEFF, // ZERO WIDTH NO-BREAK SPACE / BOM
                    -> Unit
                    else -> out.appendCodePoint(codePoint)
                }
                index += Character.charCount(codePoint)
            }
            return out.toString()
        }
    }
}

data class ApplyResult(
    val appliedCount: Int,
    val errors: List<String>,
)

data class AddLanguageResult(
    val createdCount: Int,
    val skippedCount: Int,
    val errors: List<String>,
    val resolvedInternalTags: Map<String, String> = emptyMap(),
)

private val LOG = Logger.getInstance(TranslationApplier::class.java)
