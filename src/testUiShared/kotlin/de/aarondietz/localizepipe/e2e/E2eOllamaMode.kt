package de.aarondietz.localizepipe.e2e

enum class E2eOllamaMode {
    MOCK,
    REAL,
    ;

    companion object {
        const val PROPERTY = "localizepipe.e2e.ollama.mode"

        fun parse(raw: String?): E2eOllamaMode {
            val normalized = raw?.trim()?.lowercase().orEmpty()
            if (normalized.isEmpty() || normalized == "mock") return MOCK
            if (normalized == "real") return REAL
            throw IllegalArgumentException(
                "Unknown e2e Ollama mode '$raw' in $PROPERTY; expected 'mock' or 'real'.",
            )
        }

        fun current(): E2eOllamaMode = parse(System.getProperty(PROPERTY))
    }
}
