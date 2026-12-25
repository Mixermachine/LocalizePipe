package de.aarondietz.localizepipe.apply

import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VfsUtil
import com.intellij.openapi.vfs.VirtualFile
import de.aarondietz.localizepipe.model.ResourceKind
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.BasicFileAttributes
import java.util.concurrent.TimeUnit

/**
 * Per-applier cache of base values/strings.xml parsed source order. Entries are keyed by
 * (resourceRootPath, kind) and validated against a cheap exists/size/timestamp signature so
 * streaming one-row apply calls do not reread the base file per row. Failures are cached too
 * and retried only when the source signature changes.
 */
internal class SourceOrderCache(
    private val customReader: ((VirtualFile) -> String?)? = null,
) {
    private data class Key(val resourceRootPath: String, val kind: ResourceKind)
    private data class Signature(
        val exists: Boolean,
        val vfsStamp: Long?,
        val vfsLength: Long?,
        val diskSize: Long?,
        val modifiedNanos: Long?,
    )
    private data class Entry(val signature: Signature, val extraction: SourceOrderExtraction)

    private val entries = mutableMapOf<Key, Entry>()

    var readCount: Int = 0
        private set

    fun extract(resourceRootPath: String, kind: ResourceKind): SourceOrderExtraction {
        val key = Key(resourceRootPath, kind)
        val sourcePath = baseSourcePath(resourceRootPath)
        val vfs = findVfs(sourcePath)
        val signature = signature(sourcePath, vfs)
        val cached = entries[key]
        if (cached != null && cached.signature == signature) return cached.extraction

        val extraction = if (!signature.exists) {
            SourceOrderExtraction.Missing("Base values/strings.xml is missing: $sourcePath")
        } else {
            readCount++
            val text = readSourceText(sourcePath, vfs)
            if (text == null) {
                SourceOrderExtraction.Failed(
                    SourceOrderFailureKind.MALFORMED,
                    "Unable to read base values/strings.xml: $sourcePath",
                )
            } else {
                StringsXmlSourceOrder.extractSourceOrder(text)
            }
        }
        entries[key] = Entry(signature, extraction)
        return extraction
    }

    private fun baseSourcePath(resourceRootPath: String): String {
        val root = resourceRootPath.replace('\\', '/').trimEnd('/')
        return "$root/values/strings.xml"
    }

    private fun findVfs(sourcePath: String): VirtualFile? {
        return runCatching { LocalFileSystem.getInstance().findFileByPath(sourcePath) }.getOrNull()
            ?: runCatching { LocalFileSystem.getInstance().refreshAndFindFileByPath(sourcePath) }.getOrNull()
    }

    private fun signature(sourcePath: String, vfs: VirtualFile?): Signature {
        val path = runCatching { Path.of(sourcePath) }.getOrNull()
        val diskExists = path != null && runCatching { Files.exists(path) }.getOrDefault(false)
        val attrs = if (diskExists) {
            runCatching { Files.readAttributes(path, BasicFileAttributes::class.java) }.getOrNull()
        } else {
            null
        }
        val vfsExists = vfs?.exists() == true
        return Signature(
            exists = diskExists || vfsExists,
            vfsStamp = if (vfsExists) vfs?.modificationStamp else null,
            vfsLength = if (vfsExists) vfs?.length else null,
            diskSize = attrs?.size(),
            modifiedNanos = attrs?.lastModifiedTime()?.to(TimeUnit.NANOSECONDS),
        )
    }

    private fun readSourceText(sourcePath: String, vfs: VirtualFile?): String? {
        val reader = customReader
        if (reader != null) {
            val file = vfs ?: return null
            return runCatching { reader.invoke(file) }.getOrNull()
        }
        val path = runCatching { Path.of(sourcePath) }.getOrNull()
        if (path != null && runCatching { Files.exists(path) }.getOrDefault(false)) {
            runCatching { Files.readString(path, StandardCharsets.UTF_8) }.getOrNull()?.let { return it }
        }
        return vfs?.let { runCatching { VfsUtil.loadText(it) }.getOrNull() }
    }
}
