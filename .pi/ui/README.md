# `.pi/ui` — seeing the plugin's UI without an IDE

The tool window cannot be judged from unit tests: a component can report the right size and paint
nothing, which is exactly what happened while building the model-plan tree. This folder renders the
real panel and then lets you look at it, zoom into it, and prove what changed.

Rendering happens in Kotlin because the panel is a real IntelliJ component. Everything after that is
plain Node in here, so it works without the platform and without a browser.

## Quick start

```bash
# 1. Render every scenario (Darcula, 1100x760, plus a 420px narrow case)
./.pi/ui/ui-preview.sh

# 2. What is in one of them? size, ink, clipping, and which row bands carry content
node .pi/ui/inspect.js build/tmp/panel-gallery/darcula-generating.png

# 3. Zoom into a band so 11px text is readable (nearest-neighbour, stays sharp)
node .pi/ui/crop.js build/tmp/panel-gallery/darcula-generating.png 10 88 620 130 3

# 4. Did a change actually change anything, and where?
node .pi/ui/diff.js build/tmp/before.png build/tmp/after.png
```

Artifacts land in `build/tmp/panel-gallery/`: one PNG per scenario, `contact-sheet.png` (all of them
stacked, for a single glance), and `report.txt` with the measurements the test asserted.

## Tools

| tool | what it answers |
| --- | --- |
| `ui-preview.sh [filter]` | Render and list everything. `filter` is a Gradle `--tests` pattern. |
| `inspect.js <png...>` | Dimensions, dominant background, ink coverage, bbox, right/bottom clipping, and the row bands that contain content. |
| `crop.js <png> <x> <y> <w> <h> [scale] [out]` | Crop, optionally zoom. Use a scale of 2–4 for text. |
| `diff.js <a> <b>` | Changed pixel count, changed bbox, changed row range. Proves a layout change did something. |
| `png.js` | The codec both scripts use; also exports `crop`, `scale`. No npm dependencies. |

`inspect.js` is the one that catches structural breakage fastest. A panel whose toolbar failed to
materialise shows a missing band at the top; a tree collapsed to one row shows a single 12px band where
there should be eight. Both of those are invisible to component-size assertions.

## Where the scenes are defined

`src/test/kotlin/de/aarondietz/localizepipe/ui/swing/PanelScenarioGalleryTest.kt` — the `scenarios()`
list. Each entry is a name, a `ToolWindowUiState`, an optional size, and an optional set of
languages to expand. Adding a state to look at is one entry.

Two other render tests are worth knowing:

- `ModelPlanPlatformRenderTest` — the tree alone under the real LaF, no panel wiring.
- `PanelConstructPlatformTest` — proves the panel can be built with real services at all.

## The settings page

The settings page renders the same way, through a separate test:

```bash
./.pi/ui/ui-preview.sh "*SettingsPanelRenderTest"
node .pi/ui/crop.js build/tmp/settings-preview/settings-hugging_face.png 0 230 920 180 2
```

It renders once per provider (`Ollama`, `Hugging Face`), so the panels swapping in and out are visible.
Two things it caught immediately, both real product bugs rather than render artefacts:

- Combo boxes showed raw enum names — `SMALL_HYBRID`, `HUGGING_FACE`. Both enums now carry a `label`
  and a `toString()`.
- The Hugging Face token field was a plain text field, showing the secret in clear. It is a
  `JBPasswordField` now; the render sets a dummy token so the masking is visible in the screenshot.

`@Service`-annotated state components are not discovered in a light platform test, so
`LocalizePipeSettingsConfigurable` has an internal seam (`settingsOverride`, `scanSettingsOverride`)
that the render test fills. Production leaves them null and the normal lookups run.

## Adding a scene

```kotlin
Scenario("my-case", someState, width = 1100, height = 760, expandedLanguages = setOf("de"))
```

`someState` is a `ToolWindowUiState`: `rows`, `modelPlan` (batches with a phase and their locales),
`statusText`, `progressCurrent`/`progressTotal`. The gallery feeds it through the panel's real
`updateState`, so what you see is what the tool window shows.

## How the render actually works, and its limits

The test gives the panel a real window (`JFrame` + `addNotify`) rather than laying it out by hand.
Hand-layout silently skipped the toolbar, every scroll pane's contents and the table header — the panel
looked plausible while three parts were missing.

Known limits, all deliberate:

- **One theme.** This platform build ships Darcula only; the light pass is skipped with the reason
  recorded rather than silently duplicated.
- **No interaction.** Nothing is clicked, hovered or focused; those states are not rendered.
- **No HiDPI.** Scale factor is 1.0.
- **The reference locale list is fabricated** for the previews; real scans populate it.

What it does prove: layout, spacing, truncation, colour choices, which levels are expanded, and that
the panel does not paint itself blank or off the edge.
