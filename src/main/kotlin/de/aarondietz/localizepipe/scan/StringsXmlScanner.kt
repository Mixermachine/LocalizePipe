package de.aarondietz.localizepipe.scan

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.module.ModuleUtilCore
import com.intellij.openapi.progress.ProcessCanceledException
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Computable
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.psi.search.FilenameIndex
import com.intellij.psi.search.GlobalSearchScope
import de.aarondietz.localizepipe.model.*

class StringsXmlScanner(private val project: Project) {
    fun scan(options: ScanOptions, shouldCancel: () -> Boolean = { false }): ScanResult {
        return ApplicationManager.getApplication().runReadAction(Computable<ScanResult> {
            checkCanceled(shouldCancel)
            val files = FilenameIndex.getVirtualFilesByName("strings.xml", GlobalSearchScope.projectScope(project))
            val localizedFiles = files.mapNotNull { file -> classify(file) }
                .filter { includeByResourceKind(it.kind, options) }
                .filter { includeByScope(it.moduleName, options) }
                .sortedWith(compareBy<LocalizedStringsFile> { it.resourceRootPath }.thenBy { it.kind.name }.thenBy { it.folderName })

            val grouped = localizedFiles.groupBy { GroupKey(it.resourceRootPath, it.kind, it.moduleName) }
            val detectedLocales = linkedSetOf<String>()
            val rows = mutableListOf<StringEntryRow>()
            val issues = mutableListOf<LocaleIssue>()

            for ((groupKey, groupFiles) in grouped) {
                checkCanceled(shouldCancel)
                val relativeRoot = LocalizePipeSettingsStore.rootRelativePath(groupKey.resourceRootPath)
                val profileId = ProjectLocaleProfiles.forProject(project, groupKey.kind)
                val settingsRead = LocalizePipeSettingsStore.loadForRoot(groupKey.resourceRootPath, groupKey.kind)
                val settings = when (settingsRead) {
                    is SettingsReadResult.Ok -> LocalizePipeSettings(
                        languages = settingsRead.scope.languages,
                        folderBindings = settingsRead.scope.folderBindings,
                        rootKind = settingsRead.scope.kind,
                        rootRelativePath = settingsRead.scope.rootRelativePath,
                        rootScopes = settingsRead.document.rootScopes,
                    )
                    is SettingsReadResult.Failure -> {
                        issues += settingsIssue(groupKey, relativeRoot, settingsRead.code.name, settingsRead.message)
                        LocalizePipeSettings()
                    }
                }
                val metadataRead = SourceChangeMetadataStore.loadForRoot(groupKey.resourceRootPath, groupKey.kind)
                val sourceChangeMetadata = when (metadataRead) {
                    is SourceMetadataReadResult.Ok -> metadataRead.metadata
                    is SourceMetadataReadResult.Failure -> {
                        issues += settingsIssue(groupKey, relativeRoot, metadataRead.code.name, metadataRead.message, metadata = true)
                        SourceChangeMetadata()
                    }
                }

                val resolvedFiles = groupFiles.map { file ->
                    val resolution = PlatformLocaleRegistry.resolveFolder(
                        folderName = file.folderName,
                        kind = file.kind,
                        profileId = profileId,
                        resourceRootPath = groupKey.resourceRootPath,
                        settings = settings,
                    )
                    issues += resolution.issues
                    ResolvedStringsFile(file, resolution)
                }.filter { it.file.folderName != "values" }

                // Folders without a base file are still diagnosed as orphan locale folders.
                val baseFile = groupFiles.firstOrNull { it.folderName == "values" }
                val baseEntries = baseFile?.let { readStringEntries(it.file) } ?: emptyMap()
                if (baseFile == null) {
                    for (rf in resolvedFiles) {
                        val orphanIdentity = effectiveResolutionIdentity(rf.resolution)
                        issues += LocaleIssue(
                            id = LocaleIssueProjector.issueId(
                                LocaleIssueCode.ORPHAN_LOCALE_FOLDER, groupKey.resourceRootPath, groupKey.kind,
                                profileId, rf.file.folderName, orphanIdentity,
                            ),
                            code = LocaleIssueCode.ORPHAN_LOCALE_FOLDER,
                            severity = LocaleIssueSeverity.WARNING,
                            resourceRootPath = groupKey.resourceRootPath,
                            rootRelativePath = relativeRoot,
                            profileId = profileId,
                            kind = groupKey.kind,
                            qualifier = rf.file.folderName,
                            internalLocaleTag = orphanIdentity,
                            platformTag = rf.resolution.platformTag,
                            canonicalQualifier = rf.resolution.canonicalQualifier,
                            message = "Locale folder '${rf.file.folderName}' has no base values/strings.xml in this resource root; it is reported here and no fallback row is guessed.",
                            targetInternalTag = orphanIdentity,
                        )
                    }
                }

                val blockerCodes = setOf(
                    LocaleIssueCode.SYNTAX_INVALID, LocaleIssueCode.UNKNOWN_TAG,
                    LocaleIssueCode.UNBOUND_FOLDER, LocaleIssueCode.CONFLICT,
                    LocaleIssueCode.BINDING_INVALID, LocaleIssueCode.STALE_BINDING,
                )
                val allResolvedLocaleFiles = resolvedFiles.mapNotNull { rf ->
                    val tag = PlatformLocaleRegistry.duplicateReportingIdentity(rf.resolution) ?: return@mapNotNull null
                    rf to tag
                }
                val resolvedLocaleFiles = allResolvedLocaleFiles.filter { (rf, _) ->
                    rf.resolution.issues.none { it.severity == LocaleIssueSeverity.BLOCKING && it.code in blockerCodes }
                }
                val conflictFolderNames = mutableSetOf<String>()
                val byTag = allResolvedLocaleFiles.groupBy({ it.second }, { it.first })
                for ((tag, filesForTag) in byTag) {
                    if (filesForTag.size > 1) {
                        filesForTag.forEach { conflictFolderNames += it.file.folderName }
                        for (rf in filesForTag) {
                            val others = filesForTag.filter { it !== rf }.map { it.file.folderName }
                            issues += LocaleIssue(
                                id = LocaleIssueProjector.issueId(
                                    LocaleIssueCode.CONFLICT, groupKey.resourceRootPath, groupKey.kind,
                                    profileId, rf.file.folderName, tag, "duplicate-folders",
                                ),
                                code = LocaleIssueCode.CONFLICT,
                                severity = LocaleIssueSeverity.BLOCKING,
                                resourceRootPath = groupKey.resourceRootPath,
                                rootRelativePath = relativeRoot,
                                profileId = profileId,
                                kind = groupKey.kind,
                                qualifier = rf.file.folderName,
                                internalLocaleTag = tag,
                                platformTag = rf.resolution.platformTag,
                                canonicalQualifier = rf.resolution.canonicalQualifier,
                                message = "Folder '${rf.file.folderName}' resolves to internal locale '$tag', which is also resolved by ${others.joinToString(", ") { "'$it'" }}. All are preserved for explicit conflict resolution; none is silently overwritten.",
                                targetInternalTag = tag,
                                relatedQualifiers = others,
                            )
                        }
                    }
                }
                val byCanonicalTarget = allResolvedLocaleFiles.mapNotNull { (rf, identity) ->
                    rf.resolution.canonicalQualifier?.let { canonical -> canonical to (rf to identity) }
                }.groupBy({ it.first }, { it.second })
                for ((canonical, filesForTarget) in byCanonicalTarget) {
                    if (filesForTarget.size > 1) {
                        filesForTarget.forEach { conflictFolderNames += it.first.file.folderName }
                        for ((rf, fallbackIdentity) in filesForTarget) {
                            val others = filesForTarget.filter { it.first !== rf }.map { it.first.file.folderName }
                            val identity = effectiveResolutionIdentity(rf.resolution) ?: fallbackIdentity
                            issues += LocaleIssue(
                                id = LocaleIssueProjector.issueId(
                                    LocaleIssueCode.CONFLICT, groupKey.resourceRootPath, groupKey.kind,
                                    profileId, rf.file.folderName, identity, "duplicate-target|$canonical",
                                ),
                                code = LocaleIssueCode.CONFLICT,
                                severity = LocaleIssueSeverity.BLOCKING,
                                resourceRootPath = groupKey.resourceRootPath,
                                rootRelativePath = relativeRoot,
                                profileId = profileId,
                                kind = groupKey.kind,
                                qualifier = rf.file.folderName,
                                internalLocaleTag = identity,
                                platformTag = rf.resolution.platformTag,
                                canonicalQualifier = canonical,
                                message = "Locale folder '${rf.file.folderName}' maps to canonical target '$canonical', which is also targeted by ${others.joinToString(", ") { "'$it'" }}. Resolve the duplicate before release; no folder is merged/deleted automatically.",
                                targetInternalTag = identity,
                                relatedQualifiers = others,
                            )
                        }
                    }
                }

                val operableFiles = resolvedLocaleFiles.filter { (rf, _) -> rf.file.folderName !in conflictFolderNames }
                val operableByTag = operableFiles.groupBy({ it.second }, { it.first })
                operableFiles.forEach { (rf, tag) -> detectedLocales += tag }
                if (baseEntries.isEmpty()) continue

                for ((targetLocale, filesForTag) in operableByTag) {
                    checkCanceled(shouldCancel)
                    val langSettings = LocalizePipeSettingsStore.languageSettingsFor(settings, targetLocale)
                    if (langSettings?.disabled == true) continue
                    for (rf in filesForTag) {
                        checkCanceled(shouldCancel)
                        val localeFile = rf.file
                        val localizedMap = readStringMap(localeFile.file)
                        val qualifierRaw = localeFile.qualifierRaw
                        for ((key, baseEntry) in baseEntries.toSortedMap()) {
                            checkCanceled(shouldCancel)
                            val baseText = baseEntry.text
                            val localizedText = localizedMap[key]
                            val localizedSourceHash = SourceChangeMetadataStore.hashFor(sourceChangeMetadata, targetLocale, key)
                            val currentSourceHash = SourceChangeMarkerSupport.computeSourceHash(baseText, baseEntry.localizePipeContext)
                            val status = when {
                                localizedText == null -> RowStatus.MISSING
                                localizedText == baseText -> RowStatus.IDENTICAL
                                options.trackSourceChanges && localizedSourceHash != null && localizedSourceHash != currentSourceHash -> RowStatus.SOURCE_CHANGED
                                else -> RowStatus.UP_TO_DATE
                            }
                            if (status == RowStatus.UP_TO_DATE) continue
                            if (status == RowStatus.IDENTICAL && !options.includeIdenticalToBase) continue

                            val duplicateSuffix = if (filesForTag.size > 1) "|${localeFile.folderName}" else ""
                            rows += StringEntryRow(
                                id = "${groupKey.resourceRootPath}|$targetLocale$duplicateSuffix|$key",
                                key = key,
                                baseText = baseText,
                                localizedText = localizedText,
                                proposedText = null,
                                localeTag = targetLocale,
                                localeQualifierRaw = qualifierRaw,
                                localeFilePath = localeFile.file.path,
                                resourceRootPath = groupKey.resourceRootPath,
                                moduleName = groupKey.moduleName,
                                originKind = groupKey.kind,
                                status = status,
                                translationContext = baseEntry.localizePipeContext,
                                rootRelativePath = relativeRoot,
                                internalLocaleTag = targetLocale,
                            )
                        }
                    }
                }
            }

            ScanResult(
                rows = rows.sortedWith(compareBy<StringEntryRow> { it.localeTag }.thenBy { it.key }.thenBy { it.id }),
                detectedLocales = detectedLocales,
                localeIssues = issues.distinctBy { it.id }.sortedWith(compareBy<LocaleIssue> { it.resourceRootPath }.thenBy { it.kind.name }.thenBy { it.profileId ?: "" }.thenBy { it.qualifier ?: "" }.thenBy { it.code.name }),
            )
        })
    }

    fun scanDeletionTargets(options: ScanOptions, shouldCancel: () -> Boolean = { false }): List<TranslationDeleteTarget> {
        return ApplicationManager.getApplication().runReadAction(Computable<List<TranslationDeleteTarget>> {
            checkCanceled(shouldCancel)
            val files = FilenameIndex.getVirtualFilesByName("strings.xml", GlobalSearchScope.projectScope(project))
            val localizedFiles = files.mapNotNull { file -> classify(file) }
                .filter { includeByResourceKind(it.kind, options) }
                .filter { includeByScope(it.moduleName, options) }
            val grouped = localizedFiles.groupBy { GroupKey(it.resourceRootPath, it.kind, it.moduleName) }
            val targets = mutableListOf<TranslationDeleteTarget>()

            for ((groupKey, groupFiles) in grouped) {
                checkCanceled(shouldCancel)
                val baseFile = groupFiles.firstOrNull { it.folderName == "values" } ?: continue
                val baseEntries = readStringEntries(baseFile.file)
                if (baseEntries.isEmpty()) continue
                val relativeRoot = LocalizePipeSettingsStore.rootRelativePath(groupKey.resourceRootPath)
                val profileId = ProjectLocaleProfiles.forProject(project, groupKey.kind)
                val deletionSettingsRead = LocalizePipeSettingsStore.loadForRoot(groupKey.resourceRootPath, groupKey.kind)
                if (deletionSettingsRead is SettingsReadResult.Failure) continue
                val deletionOk = deletionSettingsRead as SettingsReadResult.Ok
                val settings = LocalizePipeSettings(deletionOk.scope.languages, deletionOk.scope.folderBindings, deletionOk.scope.kind, deletionOk.scope.rootRelativePath, deletionOk.document.rootScopes)
                val deletionResolutions = groupFiles.filter { it.folderName != "values" }.map { file ->
                    file to PlatformLocaleRegistry.resolveFolder(file.folderName, groupKey.kind, profileId, groupKey.resourceRootPath, settings)
                }
                val duplicateDeletionFolders = PlatformLocaleRegistry.duplicateConflictFolderNames(
                    deletionResolutions.map { (file, resolution) -> file.folderName to resolution },
                )
                val resolved = deletionResolutions.mapNotNull { (file, resolution) ->
                    if (file.folderName in duplicateDeletionFolders) return@mapNotNull null
                    val tag = PlatformLocaleRegistry.establishedInternalIdentity(resolution) ?: return@mapNotNull null
                    Triple(file, tag, resolution)
                }
                if (resolved.isEmpty()) continue
                val localizedMaps = resolved.associateWith { (file, _, _) -> readStringMap(file.file) }
                for ((key, baseEntry) in baseEntries.toSortedMap()) {
                    checkCanceled(shouldCancel)
                    val localeEntries = resolved.mapNotNull { triple ->
                        val (localeFile, tag, _) = triple
                        if (localizedMaps[triple]?.containsKey(key) != true) return@mapNotNull null
                        TranslationDeleteLocaleEntry(
                            localeTag = tag,
                            localeQualifierRaw = localeFile.qualifierRaw,
                            localeFilePath = localeFile.file.path,
                            rootRelativePath = relativeRoot,
                            internalLocaleTag = tag,
                        )
                    }.sortedWith(compareBy<TranslationDeleteLocaleEntry> { it.localeTag }.thenBy { it.localeFilePath })
                    if (localeEntries.isEmpty()) continue
                    targets += TranslationDeleteTarget(
                        id = "${groupKey.resourceRootPath}|${groupKey.moduleName.orEmpty()}|$key",
                        key = key,
                        baseText = baseEntry.text,
                        resourceRootPath = groupKey.resourceRootPath,
                        moduleName = groupKey.moduleName,
                        originKind = groupKey.kind,
                        localeEntries = localeEntries,
                    )
                }
            }
            targets.sortedWith(compareBy<TranslationDeleteTarget> { it.key }.thenBy { it.moduleName ?: "" }.thenBy { it.resourceRootPath })
        })
    }

    fun scanLanguageTargets(options: ScanOptions, shouldCancel: () -> Boolean = { false }): List<LanguageAddTarget> {
        return ApplicationManager.getApplication().runReadAction(Computable<List<LanguageAddTarget>> {
            checkCanceled(shouldCancel)
            val files = FilenameIndex.getVirtualFilesByName("strings.xml", GlobalSearchScope.projectScope(project))
            val localizedFiles = files.mapNotNull { file -> classify(file) }
                .filter { includeByResourceKind(it.kind, options) }
                .filter { includeByScope(it.moduleName, options) }
            val grouped = localizedFiles.groupBy { GroupKey(it.resourceRootPath, it.kind, it.moduleName) }
            val targets = mutableListOf<LanguageAddTarget>()
            for ((groupKey, groupFiles) in grouped) {
                checkCanceled(shouldCancel)
                val hasBaseValuesFolder = groupFiles.any { it.folderName == "values" }
                if (!hasBaseValuesFolder) continue
                val relativeRoot = LocalizePipeSettingsStore.rootRelativePath(groupKey.resourceRootPath)
                val profileId = ProjectLocaleProfiles.forProject(project, groupKey.kind)
                val targetSettingsRead = LocalizePipeSettingsStore.loadForRoot(groupKey.resourceRootPath, groupKey.kind)
                if (targetSettingsRead is SettingsReadResult.Failure) continue
                val targetOk = targetSettingsRead as SettingsReadResult.Ok
                val settings = LocalizePipeSettings(targetOk.scope.languages, targetOk.scope.folderBindings, targetOk.scope.kind, targetOk.scope.rootRelativePath, targetOk.document.rootScopes)
                val existingLocales = groupFiles.filter { it.folderName != "values" }.mapNotNull { file ->
                    val resolution = PlatformLocaleRegistry.resolveFolder(file.folderName, groupKey.kind, profileId, groupKey.resourceRootPath, settings)
                    effectiveResolutionIdentity(resolution)
                }.distinct().sorted()
                targets += LanguageAddTarget(
                    id = "${groupKey.resourceRootPath}|${groupKey.moduleName.orEmpty()}|${groupKey.kind.name}",
                    resourceRootPath = groupKey.resourceRootPath,
                    moduleName = groupKey.moduleName,
                    originKind = groupKey.kind,
                    existingLocaleTags = existingLocales,
                )
            }
            targets.sortedWith(compareBy<LanguageAddTarget> { it.moduleName ?: "" }.thenBy { it.originKind.name }.thenBy { it.resourceRootPath })
        })
    }

    /** Release-readiness scan: every values-* locale folder, including unbased/orphan folders. */
    fun scanLocaleReadiness(options: ScanOptions, shouldCancel: () -> Boolean = { false }): List<LocaleIssue> {
        return ApplicationManager.getApplication().runReadAction(Computable<List<LocaleIssue>> {
            checkCanceled(shouldCancel)
            val files = FilenameIndex.getVirtualFilesByName("strings.xml", GlobalSearchScope.projectScope(project))
            val localizedFiles = files.mapNotNull { file -> classify(file) }
                .filter { includeByResourceKind(it.kind, options) }
                .filter { includeByScope(it.moduleName, options) }
            val issues = mutableListOf<LocaleIssue>()
            val grouped = localizedFiles.groupBy { GroupKey(it.resourceRootPath, it.kind, it.moduleName) }
            for ((groupKey, groupFiles) in grouped) {
                val relativeRoot = LocalizePipeSettingsStore.rootRelativePath(groupKey.resourceRootPath)
                val profileId = ProjectLocaleProfiles.forProject(project, groupKey.kind)
                val settingsRead = LocalizePipeSettingsStore.loadForRoot(groupKey.resourceRootPath, groupKey.kind)
                val settings = when (settingsRead) {
                    is SettingsReadResult.Ok -> LocalizePipeSettings(settingsRead.scope.languages, settingsRead.scope.folderBindings, settingsRead.scope.kind, settingsRead.scope.rootRelativePath, settingsRead.document.rootScopes)
                    is SettingsReadResult.Failure -> {
                        issues += settingsIssue(groupKey, relativeRoot, settingsRead.code.name, settingsRead.message)
                        LocalizePipeSettings()
                    }
                }
                val resolvedReadiness = groupFiles.filter { it.folderName != "values" }.map { file ->
                    file.folderName to PlatformLocaleRegistry.resolveFolder(file.folderName, groupKey.kind, profileId, groupKey.resourceRootPath, settings)
                }
                for ((_, resolution) in resolvedReadiness) issues += resolution.issues
                val eligibleReadiness = resolvedReadiness.filter { (_, r) -> PlatformLocaleRegistry.duplicateReportingIdentity(r) != null }
                val byIdentity = eligibleReadiness.mapNotNull { (folder, r) ->
                    val tag = PlatformLocaleRegistry.duplicateReportingIdentity(r) ?: return@mapNotNull null
                    tag to folder
                }.groupBy({ it.first }, { it.second })
                for ((tag, folders) in byIdentity) {
                    if (folders.size > 1) {
                        for (folder in folders) {
                            val others = folders.filter { it != folder }
                            issues += LocaleIssue(
                                id = LocaleIssueProjector.issueId(
                                    LocaleIssueCode.CONFLICT, groupKey.resourceRootPath, groupKey.kind,
                                    profileId, folder, tag, "duplicate-folders",
                                ),
                                code = LocaleIssueCode.CONFLICT,
                                severity = LocaleIssueSeverity.BLOCKING,
                                resourceRootPath = groupKey.resourceRootPath,
                                rootRelativePath = relativeRoot,
                                profileId = profileId,
                                kind = groupKey.kind,
                                qualifier = folder,
                                internalLocaleTag = tag,
                                platformTag = resolvedReadiness.firstOrNull { it.first == folder }?.second?.platformTag,
                                canonicalQualifier = resolvedReadiness.firstOrNull { it.first == folder }?.second?.canonicalQualifier,
                                message = "Folder '$folder' resolves to internal locale '$tag', which is also resolved by ${others.joinToString(", ") { "'$it'" }}. All are preserved for explicit conflict resolution; none is silently overwritten.",
                                targetInternalTag = tag,
                                relatedQualifiers = others,
                            )
                        }
                    }
                }
                val byTarget = eligibleReadiness.mapNotNull { (folder, r) ->
                    val identity = PlatformLocaleRegistry.duplicateReportingIdentity(r) ?: return@mapNotNull null
                    r.canonicalQualifier?.let { canonical -> canonical to Triple(folder, r, identity) }
                }.groupBy({ it.first }, { it.second })
                for ((canonical, folders) in byTarget) {
                    if (folders.size > 1) {
                        for ((folder, resolution, identity) in folders) {
                            val others = folders.filter { it.first != folder }.map { it.first }
                            issues += LocaleIssue(
                                id = LocaleIssueProjector.issueId(
                                    LocaleIssueCode.CONFLICT, groupKey.resourceRootPath, groupKey.kind,
                                    profileId, folder, identity, "duplicate-target|$canonical",
                                ),
                                code = LocaleIssueCode.CONFLICT,
                                severity = LocaleIssueSeverity.BLOCKING,
                                resourceRootPath = groupKey.resourceRootPath,
                                rootRelativePath = relativeRoot,
                                profileId = profileId,
                                kind = groupKey.kind,
                                qualifier = folder,
                                internalLocaleTag = identity,
                                platformTag = resolution.platformTag,
                                canonicalQualifier = canonical,
                                message = "Locale folder '$folder' maps to canonical target '$canonical', which is also targeted by ${others.joinToString(", ") { "'$it'" }}. Resolve the duplicate before release; no folder is merged/deleted automatically.",
                                targetInternalTag = identity,
                                relatedQualifiers = others,
                            )
                        }
                    }
                }
                // Bindings pointing at folders that no longer exist are stale, never auto-deleted.
                val folders = groupFiles.map { it.folderName }.toSet()
                for (binding in settings.folderBindings) {
                    if (binding.qualifier !in folders) {
                        issues += LocaleIssue(
                            id = LocaleIssueProjector.issueId(
                                LocaleIssueCode.STALE_BINDING, groupKey.resourceRootPath, groupKey.kind,
                                profileId, binding.qualifier, binding.localeTag, binding.id,
                            ),
                            code = LocaleIssueCode.STALE_BINDING,
                            severity = LocaleIssueSeverity.WARNING,
                            resourceRootPath = groupKey.resourceRootPath,
                            rootRelativePath = relativeRoot,
                            profileId = profileId,
                            kind = groupKey.kind,
                            qualifier = binding.qualifier,
                            internalLocaleTag = binding.localeTag,
                            platformTag = binding.platformTag,
                            canonicalQualifier = null,
                            message = "Binding '${binding.id}' references missing folder '${binding.qualifier}' for preserved locale '${binding.localeTag}'. It is retained and requires explicit rebind/removal; no language identity was dropped.",
                        )
                    }
                }
                if (groupFiles.none { it.folderName == "values" }) {
                    val readinessByFolder = resolvedReadiness.toMap()
                    for (file in groupFiles.filter { it.folderName != "values" }) {
                        val resolution = readinessByFolder[file.folderName]
                        val orphanIdentity = resolution?.let(::effectiveResolutionIdentity)
                        issues += LocaleIssue(
                            id = LocaleIssueProjector.issueId(
                                LocaleIssueCode.ORPHAN_LOCALE_FOLDER, groupKey.resourceRootPath,
                                groupKey.kind, profileId, file.folderName, orphanIdentity,
                            ),
                            code = LocaleIssueCode.ORPHAN_LOCALE_FOLDER,
                            severity = LocaleIssueSeverity.WARNING,
                            resourceRootPath = groupKey.resourceRootPath,
                            rootRelativePath = relativeRoot,
                            profileId = profileId,
                            kind = groupKey.kind,
                            qualifier = file.folderName,
                            internalLocaleTag = orphanIdentity,
                            platformTag = resolution?.platformTag,
                            canonicalQualifier = resolution?.canonicalQualifier,
                            message = "Locale folder '${file.folderName}' has no base values/strings.xml in this resource root.",
                        )
                    }
                }
            }
            issues.distinctBy { it.id }.sortedWith(compareBy<LocaleIssue> { it.resourceRootPath }.thenBy { it.kind.name }.thenBy { it.profileId ?: "" }.thenBy { it.qualifier ?: "" })
        })
    }

    private fun settingsIssue(group: GroupKey, relativeRoot: String, code: String, message: String, metadata: Boolean = false): LocaleIssue {
        val profileId = ProjectLocaleProfiles.forProject(project, group.kind)
        return LocaleIssue(
            id = LocaleIssueProjector.issueId(
                LocaleIssueCode.CONFLICT, group.resourceRootPath, group.kind, profileId,
                "${if (metadata) "metadata" else "settings"}-invalid|${group.moduleName.orEmpty()}",
                null, code,
            ),
            code = LocaleIssueCode.CONFLICT,
            severity = LocaleIssueSeverity.BLOCKING,
            resourceRootPath = group.resourceRootPath,
            rootRelativePath = relativeRoot,
            profileId = profileId,
            kind = group.kind,
            qualifier = null,
            internalLocaleTag = null,
            platformTag = null,
            canonicalQualifier = null,
            message = "${if (metadata) "Source hash" else "Settings"} persistence error $code: $message",
        )
    }

    private fun includeByResourceKind(kind: ResourceKind, options: ScanOptions): Boolean = when (kind) {
        ResourceKind.ANDROID_RES -> options.includeAndroidResources
        ResourceKind.COMPOSE_RESOURCES -> options.includeComposeResources
    }

    private fun includeByScope(moduleName: String?, options: ScanOptions): Boolean {
        if (options.scope == ScanScope.WHOLE_PROJECT) return true
        val currentModuleName = options.currentModuleName ?: return true
        return moduleName == currentModuleName
    }

    private fun classify(file: VirtualFile): LocalizedStringsFile? {
        val classified = ResourcePathClassifier.classify(file.path) ?: return null
        val moduleName = ModuleUtilCore.findModuleForFile(file, project)?.name
        return LocalizedStringsFile(
            file = file,
            resourceRootPath = classified.resourceRootPath,
            kind = classified.kind,
            folderName = classified.folderName,
            qualifierRaw = classified.qualifierRaw,
            normalizedLocaleTag = classified.normalizedLocaleTag,
            moduleName = moduleName,
        )
    }

    private fun readStringMap(file: VirtualFile): Map<String, String> {
        val xmlText = runCatching { file.inputStream.bufferedReader().use { it.readText() } }.getOrDefault("")
        return StringsXmlValueExtractor.extract(xmlText)
    }

    private fun readStringEntries(file: VirtualFile): Map<String, StringResourceValue> {
        val xmlText = runCatching { file.inputStream.bufferedReader().use { it.readText() } }.getOrDefault("")
        return StringsXmlValueExtractor.extractEntries(xmlText)
    }

    private data class GroupKey(val resourceRootPath: String, val kind: ResourceKind, val moduleName: String?)

    private data class LocalizedStringsFile(
        val file: VirtualFile,
        val resourceRootPath: String,
        val kind: ResourceKind,
        val folderName: String,
        val qualifierRaw: String,
        val normalizedLocaleTag: String?,
        val moduleName: String?,
    )

    private data class ResolvedStringsFile(val file: LocalizedStringsFile, val resolution: ResolvedLocaleFolder)

    private fun effectiveResolutionIdentity(resolution: ResolvedLocaleFolder): String? =
        PlatformLocaleRegistry.establishedInternalIdentity(resolution)

    private fun checkCanceled(shouldCancel: () -> Boolean) {
        if (shouldCancel()) throw ProcessCanceledException()
    }
}
