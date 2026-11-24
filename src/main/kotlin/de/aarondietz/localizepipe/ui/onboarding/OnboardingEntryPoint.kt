package de.aarondietz.localizepipe.ui.onboarding

import de.aarondietz.localizepipe.onboarding.OnboardingStore
import de.aarondietz.localizepipe.onboarding.Page

/**
 * Where an explicit `Finish setup` starts. Pure decision, so it can be tested without a project:
 * an unfinished run resumes, a completed one starts again at Welcome.
 */
internal object OnboardingEntryPoint {
    fun startPage(store: OnboardingStore = OnboardingStore.instance()): Page = store.progress().finishSetupPage()
}
