package de.aarondietz.localizepipe.translation

/**
 * What this machine's own Modelfile says about a model, read from Ollama's `/api/show`.
 *
 * A tag re-created locally with `PARAMETER num_gpu ...` is a deliberate decision about placement.
 * On the machine this was measured on, `index-translate:35b-opt` pins `num_gpu 0` — the exact
 * placement the plugin used to override with auto-fit, fail on, and then rediscover with a retry.
 * Reading the profile means the operator's work is used instead of being second-guessed.
 */
data class OllamaModelProfile(
    val reference: String,
    val parameters: Map<String, String>,
    val modelfileSource: String? = null,
) {
    /**
     * The parameters a base GGUF does not ship — i.e. what a person chose. Sampling defaults that
     * come with the published model (`stop`, `top_k`, `top_p`) are not evidence of tuning.
     */
    val tuning: Map<String, String>
        get() = ORDER.filter { parameters.containsKey(it) }.associateWith { parameters.getValue(it) }

    val isTuned: Boolean get() = parameters.keys.any { it in TUNING_KEYS }

    /** Ollama's `num_gpu 0` means "keep every layer on the CPU". */
    val pinsCpuOnly: Boolean get() = parameters["num_gpu"]?.trim()?.toIntOrNull() == 0

    /** Human-readable tuning, in a stable order: `num_gpu 0, num_ctx 2048, num_thread 8`. */
    fun tuningSummary(): String? {
        if (tuning.isEmpty()) return null
        val ordered = ORDER.filter { tuning.containsKey(it) } + (tuning.keys - ORDER.toSet()).sorted()
        return ordered.joinToString(", ") { "$it ${tuning.getValue(it)}" }
    }

    companion object {
        /**
         * Placement, context, threading and sampler knobs. Deliberately excludes `stop`, `top_k`
         * and `top_p`, which the published gemma models already carry.
         */
        val TUNING_KEYS = setOf(
            "num_gpu", "num_ctx", "num_thread", "num_batch", "num_keep",
            "main_gpu", "low_vram", "numa", "tensor_split", "use_mmap", "use_mlock", "temperature",
        )

        val ORDER = listOf("num_gpu", "num_ctx", "num_thread", "num_batch", "num_keep", "temperature")

        /** Ollama renders parameters as `key` + padding + `value`, one per line. */
        fun parseParameters(raw: String?): Map<String, String> {
            if (raw.isNullOrBlank()) return emptyMap()
            val parsed = LinkedHashMap<String, String>()
            for (line in raw.lineSequence()) {
                val trimmed = line.trim()
                if (trimmed.isEmpty()) continue
                val separator = trimmed.indexOfFirst { it.isWhitespace() }
                if (separator <= 0) continue
                val key = trimmed.substring(0, separator)
                val value = trimmed.substring(separator).trim().trim('"')
                parsed[key] = value
            }
            return parsed
        }

        fun from(reference: String, parametersRaw: String?, modelfile: String?): OllamaModelProfile {
            return OllamaModelProfile(
                reference = reference,
                parameters = parseParameters(parametersRaw),
                modelfileSource = modelfile
                    ?.lineSequence()
                    ?.map { it.trim() }
                    ?.firstOrNull { it.startsWith("FROM ") }
                    ?.removePrefix("FROM ")
                    ?.trim(),
            )
        }
    }
}
