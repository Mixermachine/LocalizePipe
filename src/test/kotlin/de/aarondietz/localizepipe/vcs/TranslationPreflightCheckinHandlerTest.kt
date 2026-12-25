package de.aarondietz.localizepipe.vcs

import com.intellij.openapi.progress.ProcessCanceledException
import com.intellij.openapi.project.DumbAware
import com.intellij.openapi.vcs.checkin.CheckinHandler
import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.settings.TranslationSettingsService

class TranslationPreflightCheckinHandlerTest : BasePlatformTestCase() {
    private lateinit var settings: TranslationSettingsService

    override fun setUp() {
        super.setUp()
        settings = TranslationSettingsService()
    }

    private fun emptyReport() = TranslationPreflightReport(emptyList(), emptyList())

    private fun findingReport() = TranslationPreflightEvaluator.evaluate(
        de.aarondietz.localizepipe.model.ScanResult(
            rows = listOf(
                de.aarondietz.localizepipe.model.StringEntryRow(
                    id = "r",
                    key = "title",
                    baseText = "Title",
                    localizedText = null,
                    proposedText = null,
                    localeTag = "de",
                    localeQualifierRaw = "de",
                    localeFilePath = "/root/res/values-de/strings.xml",
                    resourceRootPath = "/root/res",
                    moduleName = null,
                    originKind = de.aarondietz.localizepipe.model.ResourceKind.ANDROID_RES,
                    status = de.aarondietz.localizepipe.model.RowStatus.MISSING,
                    rootRelativePath = "res",
                ),
            ),
            detectedLocales = setOf("de"),
        ),
        emptyList(),
    )

    private data class Harness(
        val handler: TranslationPreflightCheckinHandler,
        val scans: MutableList<Int>,
        val decisions: MutableList<TranslationPreflightReport>,
        val messages: MutableList<String>,
    )

    private fun harness(
        scanResult: () -> TranslationPreflightScanResult = { TranslationPreflightScanResult.Completed(emptyReport()) },
        progressResult: (() -> TranslationPreflightScanResult?)? = null,
        decision: (TranslationPreflightReport) -> Boolean = { true },
        isDumb: (com.intellij.openapi.project.Project) -> Boolean = { false },
    ): Harness {
        val scans = mutableListOf<Int>()
        val decisions = mutableListOf<TranslationPreflightReport>()
        val messages = mutableListOf<String>()
        val progressRunner: PreflightProgressRunner = { _, work ->
            val override = progressResult
            if (override != null) override() else work({ false }, {})
        }
        val handler = TranslationPreflightCheckinHandler(
            project = project,
            settingsProvider = { settings },
            scanRunner = { _, _, _ ->
                scans += 1
                scanResult()
            },
            isDumbProvider = isDumb,
            progressRunner = progressRunner,
            decisionProvider = { report ->
                decisions += report
                decision(report)
            },
            messageSink = { messages += it },
        )
        return Harness(handler, scans, decisions, messages)
    }

    private fun panel(handler: TranslationPreflightCheckinHandler): TranslationPreflightCheckinPanel {
        settings.setCommitPreflightEnabledFromUi(true)
        return handler.getBeforeCheckinConfigurationPanel() as TranslationPreflightCheckinPanel
    }

    fun testHandlerIsDumbAwareAndSettingOffReturnsNoPanelAndNoScan() {
        val h = harness()
        val handlerAsAny: Any = h.handler
        assertTrue(handlerAsAny is DumbAware)
        assertNull(h.handler.getBeforeCheckinConfigurationPanel())
        assertEquals(CheckinHandler.ReturnResult.COMMIT, h.handler.beforeCheckin())
        assertTrue(h.scans.isEmpty())
    }

    fun testPanelDefaultsUncheckedAndHasExactLabelAndName() {
        val h = harness()
        val p = panel(h.handler)
        assertFalse(p.isSelected)
        assertEquals("Run LocalizePipe translation pre-flight", p.checkBox.text)
        assertEquals("commitPreflightRunCheckBox", p.checkBox.name)
        assertNotNull(p.component)
    }

    fun testUncheckedReturnsCommitWithoutScan() {
        val h = harness()
        panel(h.handler)
        assertEquals(CheckinHandler.ReturnResult.COMMIT, h.handler.beforeCheckin())
        assertTrue(h.scans.isEmpty())
    }

    fun testCheckedEmptyReportCommitsAndResetsCheckbox() {
        val h = harness()
        val p = panel(h.handler)
        p.isSelected = true
        assertEquals(CheckinHandler.ReturnResult.COMMIT, h.handler.beforeCheckin())
        assertEquals(1, h.scans.size)
        assertFalse("checkbox must reset after commit", p.isSelected)
    }

    fun testCheckedFindingsRespectDecisionAndOverride() {
        val report = findingReport()
        val commitAnyway = harness(scanResult = { TranslationPreflightScanResult.Completed(report) }, decision = { true })
        val p1 = panel(commitAnyway.handler)
        p1.isSelected = true
        assertEquals(CheckinHandler.ReturnResult.COMMIT, commitAnyway.handler.beforeCheckin())
        assertEquals(1, commitAnyway.decisions.size)
        assertFalse(p1.isSelected)

        val cancel = harness(scanResult = { TranslationPreflightScanResult.Completed(report) }, decision = { false })
        val p2 = panel(cancel.handler)
        p2.isSelected = true
        assertEquals(CheckinHandler.ReturnResult.CANCEL, cancel.handler.beforeCheckin())
        assertEquals(1, cancel.decisions.size)
        assertFalse(p2.isSelected)
    }

    fun testCheckedUnavailableIndexingCancelsWithMessageAndNoScan() {
        val h = harness(isDumb = { true })
        val p = panel(h.handler)
        p.isSelected = true
        assertEquals(CheckinHandler.ReturnResult.CANCEL, h.handler.beforeCheckin())
        assertTrue(h.scans.isEmpty())
        assertTrue(h.messages.single().contains("indexing"))
        assertFalse(p.isSelected)
    }

    fun testCancellationNullProgressAndExceptionsCancelCommit() {
        val nullProgress = harness(progressResult = { null })
        val p1 = panel(nullProgress.handler)
        p1.isSelected = true
        assertEquals(CheckinHandler.ReturnResult.CANCEL, nullProgress.handler.beforeCheckin())
        assertFalse(p1.isSelected)

        val canceledScan = harness(scanResult = { throw ProcessCanceledException() })
        val p2 = panel(canceledScan.handler)
        p2.isSelected = true
        assertEquals(CheckinHandler.ReturnResult.CANCEL, canceledScan.handler.beforeCheckin())
        assertFalse(p2.isSelected)

        val failingScan = harness(scanResult = { throw IllegalStateException("boom") })
        val p3 = panel(failingScan.handler)
        p3.isSelected = true
        assertEquals(CheckinHandler.ReturnResult.CANCEL, failingScan.handler.beforeCheckin())
        assertTrue(failingScan.messages.single().contains("boom"))
        assertFalse(p3.isSelected)
    }

    fun testRepeatedCommitAlwaysStartsUncheckedAndResetsAllPaths() {
        val report = findingReport()
        var mode = "cancel"
        val h = harness(
            scanResult = {
                if (mode == "throw") throw IllegalStateException("explode")
                if (mode == "cancel") TranslationPreflightScanResult.Completed(report) else TranslationPreflightScanResult.Completed(emptyReport())
            },
            decision = { false },
        )
        val p = panel(h.handler)
        p.isSelected = true
        assertEquals(CheckinHandler.ReturnResult.CANCEL, h.handler.beforeCheckin())
        assertEquals(1, h.scans.size)
        assertFalse(p.isSelected)

        // Next commit without re-ticking must not scan.
        assertEquals(CheckinHandler.ReturnResult.COMMIT, h.handler.beforeCheckin())
        assertEquals(1, h.scans.size)

        // Exception path resets and cancels.
        mode = "throw"
        p.isSelected = true
        assertEquals(CheckinHandler.ReturnResult.CANCEL, h.handler.beforeCheckin())
        assertEquals(2, h.scans.size)
        assertFalse(p.isSelected)

        // Re-tick with empty report commits and resets.
        mode = "empty"
        p.isSelected = true
        assertEquals(CheckinHandler.ReturnResult.COMMIT, h.handler.beforeCheckin())
        assertEquals(3, h.scans.size)
        assertFalse(p.isSelected)
    }

    fun testPanelSaveStateDoesNotPersistAndRestoreStateUnchecks() {
        val h = harness()
        val p = panel(h.handler)
        p.isSelected = true
        p.saveState()
        assertTrue("saveState must not persist our checkbox", p.isSelected)
        p.restoreState()
        assertFalse(p.isSelected)
    }
}
