package de.aarondietz.localizepipe.apply

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.command.WriteCommandAction
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.module.ModuleUtilCore
import com.intellij.openapi.progress.ProcessCanceledException
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Computable
import com.intellij.openapi.vfs.VfsUtil
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.psi.search.FilenameIndex
import com.intellij.psi.search.GlobalSearchScope
import de.aarondietz.localizepipe.model.PlatformLocaleRegistry
import de.aarondietz.localizepipe.model.ProjectLocaleProfiles
import de.aarondietz.localizepipe.model.ResolvedLocaleFolder
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.scan.ResourcePathClassifier
import de.aarondietz.localizepipe.scan.SettingsReadResult

class SourceOrderSyncManager(private val project: Project) {
    /** Test-only seam invoked in the write phase immediately before reading current file text. */
    internal var beforeWriteHook: ((VirtualFile) -> Unit)? = null

    fun syncAllTranslations(
        onProgress: (processed: Int, total: Int, updated: Int) -> Unit = { _, _, _ -> },
        shouldCancel: () -> Boolean = { false },
    ): SourceOrderSyncResult {
        val planning = ApplicationManager.getApplication().runReadAction(Computable {
            buildPlan(onProgress, shouldCancel)
        })
        var updatedFiles = 0
        var skippedFiles = planning.skippedFiles
        val errors = planning.errors.toMutableList()

        if (planning.writes.isNotEmpty()) {
            WriteCommandAction.writeCommandAction(project)
                .withName("Sync Translation XML Order")
                .run<Throwable> {
                    for (planned in planning.writes) {
                        checkCanceled(shouldCancel)
                        try {
                            beforeWriteHook?.invoke(planned.file)
                            val currentText = currentText(planned.file)
                            if (currentText != planned.oldText) {
                                skippedFiles++
                                errors += "${planned.file.path}: file changed concurrently during sync; left untouched."
                                continue
                            }
                            val document = FileDocumentManager.getInstance().getDocument(planned.file)
                            if (document != null) {
                                document.setText(planned.newText)
                                FileDocumentManager.getInstance().saveDocument(document)
                            } else {
                                VfsUtil.saveText(planned.file, planned.newText)
                            }
                            updatedFiles++
                        } catch (error: Throwable) {
                            skippedFiles++
                            errors += "${planned.file.path}: ${error.message ?: error.javaClass.simpleName}"
                        }
                    }
                }
        }

        return SourceOrderSyncResult(
            processedFiles = planning.totalFiles,
            updatedFiles = updatedFiles,
            unchangedFiles = planning.unchangedFiles,
            skippedFiles = skippedFiles,
            errors = errors,
        )
    }

    private fun buildPlan(
        onProgress: (processed: Int, total: Int, updated: Int) -> Unit,
        shouldCancel: () -> Boolean,
    ): PlanningResult {
        val allFiles = findLocalizedFiles()
        val localizedFiles = allFiles.filter { it.folderName != "values" }
        val total = localizedFiles.size
        val grouped = allFiles.groupBy { GroupKey(it.resourceRootPath, it.kind, it.moduleName) }
        val writes = mutableListOf<PlannedWrite>()
        val errors = mutableListOf<String>()
        var processed = 0
        var skipped = 0
        var unchanged = 0

        // Group order deterministic to keep progress predictable.
        val sortedGroups = grouped.entries.sortedWith(
            compareBy({ it.key.resourceRootPath }, { it.key.kind.name }, { it.key.moduleName ?: "" }),
        )
        for ((groupKey, groupFiles) in sortedGroups) {
            checkCanceled(shouldCancel)
            val groupLocalized = groupFiles.filter { it.folderName != "values" }.sortedBy { it.file.path }
            if (groupLocalized.isEmpty()) continue

            fun finishSkippedGroup(message: String) {
                errors += message
                for (file in groupLocalized) {
                    checkCanceled(shouldCancel)
                    skipped++
                    processed++
                    onProgress(processed, total, writes.size)
                }
            }

            val baseFile = groupFiles.firstOrNull { it.folderName == "values" }
            if (baseFile == null) {
                finishSkippedGroup("${groupKey.resourceRootPath}: base values/strings.xml is missing; skipped ${groupLocalized.size} translation file(s).")
                continue
            }
            val settingsRead = LocalizePipeSettingsStore.loadForRoot(groupKey.resourceRootPath, groupKey.kind)
            if (settingsRead is SettingsReadResult.Failure) {
                finishSkippedGroup("${groupKey.resourceRootPath}: settings load failed (${settingsRead.code.name}) — ${settingsRead.message}; skipped ${groupLocalized.size} translation file(s).")
                continue
            }
            val settingsOk = settingsRead as SettingsReadResult.Ok
            val settings = LocalizePipeSettings(
                settingsOk.scope.languages,
                settingsOk.scope.folderBindings,
                settingsOk.scope.kind,
                settingsOk.scope.rootRelativePath,
                settingsOk.document.rootScopes,
            )
            val baseText = readCurrentText(baseFile.file)
            val extraction = if (baseText == null) {
                SourceOrderExtraction.Failed(SourceOrderFailureKind.MALFORMED, "Unable to read base values/strings.xml: ${baseFile.file.path}")
            } else {
                StringsXmlSourceOrder.extractSourceOrder(baseText)
            }
            if (extraction !is SourceOrderExtraction.Success) {
                val message = when (extraction) {
                    is SourceOrderExtraction.Missing -> extraction.message
                    is SourceOrderExtraction.Empty -> extraction.message
                    is SourceOrderExtraction.Failed -> extraction.message
                    is SourceOrderExtraction.Success -> ""
                }
                finishSkippedGroup("${baseFile.file.path}: $message")
                continue
            }
            val sourceKeys = extraction.keys
            val profileId = ProjectLocaleProfiles.forProject(project, groupKey.kind)
            val resolutions: Map<String, ResolvedLocaleFolder> = groupLocalized.associate { file ->
                file.folderName to PlatformLocaleRegistry.resolveFolder(file.folderName, groupKey.kind, profileId, groupKey.resourceRootPath, settings)
            }
            val siblings = groupLocalized.map { it.folderName to resolutions.getValue(it.folderName) }
            val duplicateFolders = PlatformLocaleRegistry.duplicateConflictFolderNames(siblings)

            for (file in groupLocalized) {
                checkCanceled(shouldCancel)
                val resolution = resolutions.getValue(file.folderName)
                val refusal = LocaleFolderEditability.refusal(
                    resolution = resolution,
                    folderName = file.folderName,
                    kind = groupKey.kind,
                    profileId = profileId,
                    expectedIdentity = null,
                    siblings = siblings,
                    duplicateConflictFolders = duplicateFolders,
                )
                if (refusal != null) {
                    skipped++
                    errors += "${file.file.path}: ${refusal.message}"
                } else {
                    val currentText = readCurrentText(file.file)
                    if (currentText == null) {
                        skipped++
                        errors += "${file.file.path}: unable to read translation file."
                    } else {
                        val reordered = StringsXmlSourceOrder.reorderStringsXml(currentText, sourceKeys)
                        when {
                            reordered.error != null -> {
                                skipped++
                                errors += "${file.file.path}: ${reordered.error}"
                            }
                            !reordered.changed -> unchanged++
                            else -> writes += PlannedWrite(
                                file = file.file,
                                oldText = currentText,
                                newText = reordered.text,
                            )
                        }
                    }
                }
                processed++
                onProgress(processed, total, writes.size)
            }
        }
        return PlanningResult(total, unchanged, skipped, writes, errors)
    }

    private fun findLocalizedFiles(): List<DiscoveredStringsFile> {
        return FilenameIndex.getVirtualFilesByName("strings.xml", GlobalSearchScope.projectScope(project)).mapNotNull { file ->
            val moduleName = ModuleUtilCore.findModuleForFile(file, project)?.name
            ResourcePathClassifier.classify(file.path)?.let { classified ->
                DiscoveredStringsFile(
                    file = file,
                    resourceRootPath = classified.resourceRootPath,
                    kind = classified.kind,
                    folderName = classified.folderName,
                    moduleName = moduleName,
                )
            }
        }
    }

    private fun readCurrentText(file: VirtualFile): String? {
        val document = FileDocumentManager.getInstance().getDocument(file)
        if (document != null) return document.text
        return runCatching { VfsUtil.loadText(file) }.getOrNull()
    }

    private fun currentText(file: VirtualFile): String? = readCurrentText(file)

    private fun checkCanceled(shouldCancel: () -> Boolean) {
        if (shouldCancel()) throw ProcessCanceledException()
    }

    private data class GroupKey(val resourceRootPath: String, val kind: ResourceKind, val moduleName: String?)
    private data class DiscoveredStringsFile(
        val file: VirtualFile,
        val resourceRootPath: String,
        val kind: ResourceKind,
        val folderName: String,
        val moduleName: String?,
    )
    private data class PlannedWrite(val file: VirtualFile, val oldText: String, val newText: String)
    private data class PlanningResult(
        val totalFiles: Int,
        val unchangedFiles: Int,
        val skippedFiles: Int,
        val writes: List<PlannedWrite>,
        val errors: List<String>,
    )
}

data class SourceOrderSyncResult(
    val processedFiles: Int,
    val updatedFiles: Int,
    val unchangedFiles: Int,
    val skippedFiles: Int,
    val errors: List<String>,
)
