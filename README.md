# LocalizePipe

LocalizePipe is an IntelliJ plugin that helps you localize `strings.xml` files faster.

It scans your project, finds missing translations, generates suggestions with local AI through Ollama, and writes
them back into your language files.

## What It Does

- Finds untranslated strings in Android and Compose Multiplatform projects
- Shows missing locales in one place
- Generates translations locally with Ollama (no remote translation provider)
- Validates placeholders and XML safety before writing
- Applies changes directly to `strings.xml`

## Why Use It

- Save time on repetitive translation work
- Keep translation flow inside IntelliJ
- Use local models with Ollama for privacy and speed

## Ollama Setup

1. Install Ollama from <https://ollama.com/download>.
   Ollama must answer at `http://127.0.0.1:11434` unless you configure another local loopback URL
   (`http://127.0.0.1:<port>` or `http://[::1]:<port>`).

2. Start Ollama. LocalizePipe offers two ways:

   - **Start it yourself** (for example, launch the Ollama app or run `ollama serve`). LocalizePipe
     treats an already-running daemon as external and never stops it.
   - **Let LocalizePipe start an installed daemon when needed.** This is an opt-in checkbox,
     offered during setup and in **Settings ▸ Advanced ▸ Connection**:
     - *Start installed Ollama automatically when needed* — starts the installed local daemon only
       when a translation, test, model download or model removal needs it. Off by default.
     - *Ollama executable (optional)* — absolute path to `ollama` when it is not on `PATH` or in a
       standard install location. Leave blank to auto-detect.
     - *Stop LocalizePipe-started Ollama when the IDE exits* — on by default; applies only to a
       process started by LocalizePipe.
     - **Start Ollama** / **Stop Ollama** act immediately using the URL and path currently shown in
       Settings. The setup wizard likewise shows **Start Ollama** when the local endpoint is not
       answering, including when the executable cannot be found.

   Remote endpoints, HTTPS and arbitrary hostnames are not process-managed; LocalizePipe only
   manages an installed daemon bound to a literal loopback endpoint.

3. Install translation models in the setup wizard's **Models** step, or in **Settings ▸ Models**.
   Small hybrid requires both:

   - TranslateGemma 12B (`translategemma:12b`)
   - Index-Translate 9B (Hugging Face pull `hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M`)

4. Keep the default endpoint unless you changed it intentionally:

   - Base URL: `http://127.0.0.1:11434`

## Quick Start

1. Open your project in IntelliJ.
2. Complete the **LocalizePipe setup** wizard, or open the **LocalizePipe** tool window on the right.
3. In **Settings**, confirm the source locale tag (for example `en`) and Ollama endpoint.
4. Click **Rescan**.
5. Click **Translate + Write**.
6. Review the changed `strings.xml` files and commit.

## Supported Resource Layouts

- Android: `*/src/*/res/values*/strings.xml`
- Compose: `*/src/commonMain/composeResources/values*/strings.xml`

## Troubleshooting

- **"Nothing answers at …"**: install Ollama, press **Start Ollama** (or start Ollama yourself),
  then press **Check again**. Install guidance remains visible until the endpoint answers.
- **"Ollama executable not found"**: install Ollama, or set the absolute executable path in
  **Settings ▸ Advanced ▸ Connection**.
- **"Model missing"**: install the required models from **Settings ▸ Models**.
- **Slow responses**: lower the load on your machine or raise the request timeout in Settings.

## Build From Source

```bash
./gradlew build
```

Run in a sandbox IDE:

```bash
./gradlew runIde
```

Run the unit tests:

```bash
./gradlew test
```

## License

This project is licensed under the Apache License 2.0.

See the `LICENSE` file for the full text.
