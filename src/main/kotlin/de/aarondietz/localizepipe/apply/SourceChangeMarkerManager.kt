package de.aarondietz.localizepipe.apply

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.command.WriteCommandAction
import com.intellij.openapi.module.ModuleUtilCore
import com.intellij.openapi.progress.ProcessCanceledException
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Computable
import com.intellij.psi.search.FilenameIndex
import com.intellij.psi.search.GlobalSearchScope
import de.aarondietz.localizepipe.model.PlatformLocaleRegistry
import de.aarondietz.localizepipe.model.ProjectLocaleProfiles
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.scan.*

class SourceChangeMarkerManager(private val project: Project) {
    fun populateMarkers(
        onProgress: (processedCount: Int, totalCount: Int, changedEntries: Int) -> Unit = { _, _, _ -> },
        shouldCancel: () -> Boolean = { false },
    ): MarkerMaintenanceResult {
        val plan = buildPopulatePlan(onProgress, shouldCancel)
        return applyPlan("Populate LocalizePipe Source Change Hashes", plan, shouldCancel)
    }

    fun removeMarkers(
        onProgress: (processedCount: Int, totalCount: Int, changedEntries: Int) -> Unit = { _, _, _ -> },
        shouldCancel: () -> Boolean = { false },
    ): MarkerMaintenanceResult {
        val plan = buildRemovePlan(onProgress, shouldCancel)
        return applyPlan("Remove LocalizePipe Source Change Hashes", plan, shouldCancel)
    }

    fun updateHash(
        resourceRootPath: String,
        localeTag: String,
        key: String,
        baseText: String,
        localizePipeContext: String?,
    ) = updateHash(resourceRootPath, inferKind(resourceRootPath), localeTag, key, baseText, localizePipeContext)

    fun updateHash(
        resourceRootPath: String,
        kind: ResourceKind,
        localeTag: String,
        key: String,
        baseText: String,
        localizePipeContext: String?,
    ) {
        val sourceHash = SourceChangeMarkerSupport.computeSourceHash(baseText, localizePipeContext)
        val result = SourceChangeMetadataStore.updateForRoot(resourceRootPath, kind) { current ->
            SourceChangeMetadataStore.upsertHash(current, localeTag, key, sourceHash)
        }
        if (result is SourceMetadataWriteResult.Failure) {
            error("Source hash update failed (${result.code}): ${result.message}")
        }
    }

    fun removeHash(resourceRootPath: String, localeTag: String, key: String) =
        removeHash(resourceRootPath, inferKind(resourceRootPath), localeTag, key)

    fun removeHash(resourceRootPath: String, kind: ResourceKind, localeTag: String, key: String) {
        val result = SourceChangeMetadataStore.updateForRoot(resourceRootPath, kind) { current ->
            SourceChangeMetadataStore.removeHash(current, localeTag, key)
        }
        if (result is SourceMetadataWriteResult.Failure) {
            error("Source hash removal failed (${result.code}): ${result.message}")
        }
    }

    private data class FileMetadataUpdate(
        val resourceRootPath: String,
        val kind: ResourceKind,
        val metadata: SourceChangeMetadata,
        val clear: Boolean = false,
    )

    private data class MarkerMaintenancePlan(
        val totalFiles: Int,
        val updates: List<FileMetadataUpdate>,
    )

    private fun buildPopulatePlan(
        onProgress: (processedCount: Int, totalCount: Int, changedEntries: Int) -> Unit,
        shouldCancel: () -> Boolean,
    ): MarkerMaintenancePlan {
        return ApplicationManager.getApplication().runReadAction(Computable {
            val localizedFiles = findLocalizedFiles()
            val grouped = localizedFiles.groupBy { GroupKey(it.resourceRootPath, it.kind, it.moduleName) }
            val localeFiles = localizedFiles.filter { it.folderName != "values" }
            val updates = mutableListOf<FileMetadataUpdate>()
            var processedCount = 0
            var changedEntries = 0

            for ((groupKey, groupFiles) in grouped) {
                checkCanceled(shouldCancel)
                val baseFile = groupFiles.firstOrNull { it.folderName == "values" } ?: continue
                val baseEntries = readStringEntries(baseFile.file)
                if (baseEntries.isEmpty()) continue
                val relativeRoot = LocalizePipeSettingsStore.rootRelativePath(groupKey.resourceRootPath)
                val profileId = ProjectLocaleProfiles.forProject(project, groupKey.kind)
                val settingsRead = LocalizePipeSettingsStore.loadForRoot(groupKey.resourceRootPath, groupKey.kind)
                if (settingsRead is SettingsReadResult.Failure) continue
                val settingsOk = settingsRead as SettingsReadResult.Ok
                val settings = LocalizePipeSettings(settingsOk.scope.languages, settingsOk.scope.folderBindings, settingsOk.scope.kind, settingsOk.scope.rootRelativePath, settingsOk.document.rootScopes)
                val metadataRead = SourceChangeMetadataStore.loadForRoot(groupKey.resourceRootPath, groupKey.kind)
                if (metadataRead is SourceMetadataReadResult.Failure) continue
                var metadata = (metadataRead as SourceMetadataReadResult.Ok).metadata
                val original = metadata

                val localeFilesInGroup = groupFiles.filter { it.folderName != "values" }
                val markerResolutions = localeFilesInGroup.associate { file ->
                    file.folderName to PlatformLocaleRegistry.resolveFolder(file.folderName, groupKey.kind, profileId, groupKey.resourceRootPath, settings)
                }
                val duplicateMarkerFolders = PlatformLocaleRegistry.duplicateConflictFolderNames(
                    localeFilesInGroup.map { file -> file.folderName to markerResolutions.getValue(file.folderName) },
                )
                for (localeFile in localeFilesInGroup) {
                    checkCanceled(shouldCancel)
                    if (localeFile.folderName in duplicateMarkerFolders) continue
                    val resolution = markerResolutions.getValue(localeFile.folderName)
                    val localeTag = PlatformLocaleRegistry.establishedInternalIdentity(resolution) ?: continue
                    for ((key, _) in readStringEntries(localeFile.file)) {
                        val baseEntry = baseEntries[key] ?: continue
                        if (SourceChangeMetadataStore.hashFor(metadata, localeTag, key) != null) continue
                        metadata = SourceChangeMetadataStore.upsertHash(
                            metadata = metadata,
                            localeTag = localeTag,
                            key = key,
                            hash = SourceChangeMarkerSupport.computeSourceHash(baseEntry.text, baseEntry.localizePipeContext),
                        )
                        changedEntries++
                    }
                    processedCount++
                    onProgress(processedCount, localeFiles.size, changedEntries)
                }
                if (metadata != original) updates += FileMetadataUpdate(groupKey.resourceRootPath, groupKey.kind, metadata)
            }
            MarkerMaintenancePlan(totalFiles = localeFiles.size, updates = updates)
        })
    }

    private fun buildRemovePlan(
        onProgress: (processedCount: Int, totalCount: Int, changedEntries: Int) -> Unit,
        shouldCancel: () -> Boolean,
    ): MarkerMaintenancePlan {
        return ApplicationManager.getApplication().runReadAction(Computable {
            val localeFiles = findLocalizedFiles().filter { it.folderName != "values" }
            val roots = localeFiles.map { it.resourceRootPath to it.kind }.distinct().sortedWith(compareBy({ it.first }, { it.second.name }))
            val updates = mutableListOf<FileMetadataUpdate>()
            var processed = 0
            var changed = 0
            for ((root, kind) in roots) {
                checkCanceled(shouldCancel)
                val read = SourceChangeMetadataStore.loadForRoot(root, kind)
                if (read is SourceMetadataReadResult.Ok && !read.metadata.isEmpty()) {
                    changed += read.metadata.localeHashes.values.sumOf { it.size }
                    updates += FileMetadataUpdate(root, kind, SourceChangeMetadata(), clear = true)
                }
                processed++
                onProgress(processed, roots.size, changed)
            }
            MarkerMaintenancePlan(totalFiles = roots.size, updates = updates)
        })
    }

    private fun applyPlan(
        commandName: String,
        plan: MarkerMaintenancePlan,
        shouldCancel: () -> Boolean,
    ): MarkerMaintenanceResult {
        val errors = mutableListOf<String>()
        var updatedFiles = 0
        var updatedEntries = 0
        WriteCommandAction.writeCommandAction(project)
            .withName(commandName)
            .run<Throwable> {
                for (update in plan.updates) {
                    checkCanceled(shouldCancel)
                    try {
                        val result = SourceChangeMetadataStore.updateForRoot(update.resourceRootPath, update.kind) { current ->
                            if (update.clear) SourceChangeMetadata() else update.metadata
                        }
                        if (result is SourceMetadataWriteResult.Failure) {
                            errors += "${SourceChangeMetadataStore.metadataFilePath(update.resourceRootPath)}: ${result.code} — ${result.message}"
                        } else {
                            updatedFiles++
                            updatedEntries += if (update.clear) update.metadata.localeHashes.values.sumOf { it.size } else update.metadata.localeHashes.values.sumOf { it.size }
                        }
                    } catch (error: Throwable) {
                        errors += "${SourceChangeMetadataStore.metadataFilePath(update.resourceRootPath)}: ${error.message}"
                    }
                }
            }
        return MarkerMaintenanceResult(
            processedFiles = plan.totalFiles,
            updatedFiles = updatedFiles,
            updatedEntries = updatedEntries,
            errors = errors,
        )
    }

    private fun findLocalizedFiles(): List<LocalizedStringsFile> {
        return FilenameIndex.getVirtualFilesByName("strings.xml", GlobalSearchScope.projectScope(project)).mapNotNull { file ->
            val moduleName = ModuleUtilCore.findModuleForFile(file, project)?.name
            ResourcePathClassifier.classify(file.path)?.let { classified ->
                LocalizedStringsFile(
                    file = file,
                    resourceRootPath = classified.resourceRootPath,
                    kind = classified.kind,
                    folderName = classified.folderName,
                    moduleName = moduleName,
                )
            }
        }
    }

    private fun readStringEntries(file: com.intellij.openapi.vfs.VirtualFile): Map<String, StringResourceValue> {
        val xmlText = runCatching { file.inputStream.bufferedReader().use { it.readText() } }.getOrDefault("")
        return StringsXmlValueExtractor.extractEntries(xmlText)
    }

    private fun inferKind(resourceRootPath: String): ResourceKind =
        if (resourceRootPath.replace('\\', '/').contains("composeResources")) ResourceKind.COMPOSE_RESOURCES else ResourceKind.ANDROID_RES

    private fun checkCanceled(shouldCancel: () -> Boolean) {
        if (shouldCancel()) throw ProcessCanceledException()
    }

    private data class GroupKey(val resourceRootPath: String, val kind: ResourceKind, val moduleName: String?)
    private data class LocalizedStringsFile(
        val file: com.intellij.openapi.vfs.VirtualFile,
        val resourceRootPath: String,
        val kind: ResourceKind,
        val folderName: String,
        val moduleName: String?,
    )
}

data class MarkerMaintenanceResult(
    val processedFiles: Int,
    val updatedFiles: Int,
    val updatedEntries: Int,
    val errors: List<String>,
)
