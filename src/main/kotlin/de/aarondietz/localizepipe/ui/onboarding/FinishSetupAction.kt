package de.aarondietz.localizepipe.ui.onboarding

import com.intellij.openapi.actionSystem.AnAction
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.project.Project

/**
 * The way back into the wizard after `Not now` or a completed run.
 *
 * It resumes at the first page whose output is not committed, and starts a new run when the last
 * one was completed — a user who changed machine or freed disk must be able to run setup again.
 */
internal class FinishSetupAction : AnAction() {
    override fun actionPerformed(event: AnActionEvent) {
        val project = event.project ?: return
        openOnboardingWizard(project, startAt = OnboardingEntryPoint.startPage())
    }
}
