package de.aarondietz.localizepipe.ui.onboarding

import com.intellij.ide.BrowserUtil
import com.intellij.notification.NotificationAction
import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.openapi.components.service
import com.intellij.openapi.project.Project
import de.aarondietz.localizepipe.LocalizePipeBundle.message
import de.aarondietz.localizepipe.settings.TranslationSettingsService

/** Where a user who actually used the removed provider can say so. */
internal const val LOCALIZE_PIPE_ISSUES_URL = "https://github.com/Mixermachine/LocalizePipe/issues"

/**
 * Says sorry once, to the only users who are affected: those whose settings were migrated away from
 * Hugging Face.
 *
 * Removing a provider is a behaviour change they did not ask for — their translations now run
 * through Ollama. A silent upgrade would be easier to ship and worse to receive, so the notice names
 * the removal, apologises, and points at a place to say "we were using this". It is shown once: the
 * migration flag is cleared as soon as the balloon is posted.
 */
internal object ProviderRemovalNotifier {
    fun notifyIfNeeded(project: Project) {
        val settings = project.getService(TranslationSettingsService::class.java)
            ?: com.intellij.openapi.application.ApplicationManager.getApplication()
                .getService(TranslationSettingsService::class.java)
            ?: return
        if (!settings.wasMigratedFromHuggingFace()) return

        val group = NotificationGroupManager.getInstance().getNotificationGroup("LocalizePipe.Setup")
        val notification = group.createNotification(
            message("provider.removed.title"),
            message("provider.removed.body"),
            NotificationType.INFORMATION,
        )
        notification.addAction(
            NotificationAction.createSimple(message("provider.removed.action")) {
                BrowserUtil.browse(LOCALIZE_PIPE_ISSUES_URL)
            },
        )
        notification.notify(project)
        // Cleared after posting, so a dismissed balloon is not shown again on the next project open.
        settings.acknowledgeProviderMigration()
    }
}
