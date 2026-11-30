package de.aarondietz.localizepipe.translation.service

import org.junit.Assert.assertEquals
import org.junit.Test
import kotlin.reflect.full.primaryConstructor

/**
 * The constructor's shape is load-bearing, and the compiler only whispers about it.
 *
 * While `sourceLocaleTagProvider` sat in the middle, `LocalAiTranslationService(settings) { "en" }`
 * bound its trailing lambda to `modelUnloader`: a model unloader got installed and the source
 * language silently fell back to the stored setting. Nine call sites did exactly that, and the only
 * complaint was "Expression is unused". This pins which parameter a trailing lambda reaches.
 */
class TranslationServiceConstructorTest {

    @Test
    fun aTrailingLambdaIsTheSourceLanguageProvider() {
        val names = LocalAiTranslationService::class.primaryConstructor!!.parameters.map { it.name }

        assertEquals("sourceLocaleTagProvider", names.last())
        // The trap itself: the parameter a trailing lambda used to reach.
        assertEquals("modelUnloader", names[names.lastIndex - 1])
    }
}
