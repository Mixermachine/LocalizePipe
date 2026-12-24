package de.aarondietz.localizepipe.ui.dialog

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.model.LanguageAddTarget
import de.aarondietz.localizepipe.model.ResourceKind
import org.junit.Assert.*

class PlatformLocaleDialogsTest : BasePlatformTestCase() {
    override fun setUp() {
        super.setUp()
        val base = project.basePath?.let { java.nio.file.Path.of(it) } ?: error("test project basePath missing")
        java.nio.file.Files.createDirectories(base)
        java.nio.file.Files.writeString(
            base.resolve("build.gradle.kts"),
            "android { defaultConfig { minSdk = 21 } }\norg.jetbrains.compose version \"1.10.1\"\n",
        )
    }

    fun testOverridePickerPreservesExistingAliasOnConfirm() {
        val dialog = LanguageSelectionDialog(project, "sr-ME")
        dialog.buildCenterPanelForTest()
        val visible = dialog.visibleTagsForTest()
        assertTrue("all distinct translation identities remain selectable", visible.containsAll(listOf("cnr", "cnr-Latn", "sr-ME")))
        assertEquals("confirming the preselected alias must return it unchanged", "sr-ME", dialog.confirmForTest())

        val dialog2 = LanguageSelectionDialog(project, "cnr-Latn")
        dialog2.buildCenterPanelForTest()
        assertEquals("cnr-Latn", dialog2.confirmForTest())

        val dialog3 = LanguageSelectionDialog(project, "cnr")
        dialog3.buildCenterPanelForTest()
        assertEquals("cnr", dialog3.confirmForTest())
    }

    fun testOverridePickerSearchAndSelectionUsesSharedAliasFields() {
        val dialog = LanguageSelectionDialog(project, "cnr")
        dialog.buildCenterPanelForTest()
        dialog.setQueryForTest("sr-Latn-ME")
        val visible = dialog.visibleTagsForTest()
        assertTrue("platform tag search must reach cnr translation identities", visible.any { it == "cnr" || it == "cnr-Latn" || it == "sr-ME" })
        dialog.setQueryForTest("cnr-Cyrl")
        assertTrue(dialog.visibleTagsForTest().contains("cnr-Cyrl"))
    }

    fun testAddLanguageSearchesCatalogAndRefusesPlatformEquivalentConflict() {
        val root = "C:/project/android/res"
        val target = LanguageAddTarget(
            id = "root1",
            resourceRootPath = root,
            moduleName = "app",
            originKind = ResourceKind.ANDROID_RES,
            existingLocaleTags = emptyList(),
        )
        val dialog = AddLanguageDialog(project, listOf(target), null, emptySet())
        dialog.buildCenterPanelForTest()
        val cnrResults = dialog.searchForTest("cnr")
        assertTrue(cnrResults.isNotEmpty())
        assertEquals("cnr-Latn", cnrResults.first())
        val options = dialog.catalogOptionsForTest().toMap()
        assertTrue(options["cnr-Latn"].orEmpty().contains("values-b+sr+Latn+ME"))
        assertTrue(options["cnr-Cyrl"].orEmpty().contains("values-b+sr+Cyrl+ME"))

        // Platform-equivalent legacy existing folder/tag must refuse before any VFS/settings write.
        val conflictingTarget = target.copy(existingLocaleTags = listOf("cnr"))
        val conflictDialog = AddLanguageDialog(project, listOf(conflictingTarget), null, emptySet())
        conflictDialog.buildCenterPanelForTest()
        conflictDialog.selectTagForTest("cnr-Latn")
        assertNull("platform-equivalent existing locale must be refused", conflictDialog.applyForTest())
        assertNotNull(conflictDialog.errorTextForTest())
    }

    fun testAddLanguageDefaultComposeCatalogDiffersFromAndroid() {
        val target = LanguageAddTarget(
            id = "compose",
            resourceRootPath = "C:/project/shared/src/commonMain/composeResources",
            moduleName = "shared",
            originKind = ResourceKind.COMPOSE_RESOURCES,
            existingLocaleTags = emptyList(),
        )
        val dialog = AddLanguageDialog(project, listOf(target), null, emptySet())
        dialog.buildCenterPanelForTest()
        val options = dialog.catalogOptionsForTest().toMap()
        assertTrue(options["cnr-Latn"].orEmpty().contains("values-b+cnr+Latn"))
        assertFalse(options["cnr-Latn"].orEmpty().contains("values-b+sr+Latn+ME"))
    }
}
