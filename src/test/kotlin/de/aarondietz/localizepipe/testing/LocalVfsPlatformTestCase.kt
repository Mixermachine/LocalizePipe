package de.aarondietz.localizepipe.testing

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.module.ModuleManager
import com.intellij.openapi.roots.ModuleRootManager
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.testFramework.fixtures.BasePlatformTestCase
import com.intellij.testFramework.fixtures.TempDirTestFixture
import com.intellij.testFramework.fixtures.impl.TempDirTestFixtureImpl
import java.nio.file.Files
import java.nio.file.Path

/**
 * Platform test fixture backed by real LocalFileSystem files under a temp dir that is also
 * registered as a project content root, so FilenameIndex, VFS, java.nio writes and migration
 * moves all observe the same paths (unlike LightTempDir's virtual /src tree).
 */
abstract class LocalVfsPlatformTestCase : BasePlatformTestCase() {
    override fun createTempDirTestFixture(): TempDirTestFixture = TempDirTestFixtureImpl()

    protected fun fixtureBasePath(): Path =
        Path.of(myFixture.getTempDirFixture().getTempDirPath()).toAbsolutePath().normalize()

    protected fun rootPath(relativeRoot: String): String =
        fixtureBasePath().resolve(relativeRoot).normalize().toString().replace('\\', '/')

    protected fun writeGradleProfile(text: String) {
        val bases = setOf(Path.of(project.basePath!!).toAbsolutePath().normalize(), fixtureBasePath())
        for (base in bases) {
            Files.createDirectories(base)
            Files.writeString(base.resolve("build.gradle.kts"), text)
        }
    }

    override fun setUp() {
        super.setUp()
        val fixtureRoot = fixtureBasePath()
        Files.createDirectories(fixtureRoot)
        val rootFile = LocalFileSystem.getInstance().refreshAndFindFileByPath(fixtureRoot.toString().replace('\\', '/'))
            ?: error("Cannot refresh fixture root $fixtureRoot")
        val module = ModuleManager.getInstance(project).modules.firstOrNull() ?: error("Test module missing")
        val model = ModuleRootManager.getInstance(module).modifiableModel
        model.addContentEntry(rootFile)
        ApplicationManager.getApplication().runWriteAction { model.commit() }
        writeGradleProfile("android { defaultConfig { minSdk = 21 } }\norg.jetbrains.compose version \"1.10.1\"\n")
    }
}
