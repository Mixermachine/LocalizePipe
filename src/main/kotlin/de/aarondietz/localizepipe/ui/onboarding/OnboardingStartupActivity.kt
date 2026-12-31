package de.aarondietz.localizepipe.ui.onboarding

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.startup.ProjectActivity

/**
 * Offers the wizard once per installation, after the project has opened.
 *
 * The offer is recorded before the dialog appears, so `Not now` is honoured for good and a second
 * project open does not nag (D4). The wizard is offered, never forced: it is a dialog the user can
 * close, and the tool window's `Finish setup` is the way back in.
 */
internal class OnboardingStartupActivity : ProjectActivity {
    override suspend fun execute(project: Project) {
        // Never in tests: a startup dialog would block every platform test that opens a project.
        if (ApplicationManager.getApplication().isUnitTestMode) return
        ApplicationManager.getApplication().invokeLater {
            if (project.isDisposed) return@invokeLater
            // The apology comes first: if the wizard also opens, the user should already know why
            // the provider field they configured is gone.
            runCatching { ProviderRemovalNotifier.notifyIfNeeded(project) }
            runCatching { maybeAutoOpenOnboarding(project) }
        }
    }
}
