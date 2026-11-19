---
title: "Onboarding and settings rework: small hybrid by default, local-only, Hugging Face removed"
status: draft
created: "2026-11-19T13:48:22.427Z"
type: feature
---

# Onboarding and settings rework

Design only. No code until the open questions at the bottom are answered.

## The problem with what we have

We built the routing engine first and the shop window last. The result is a settings page that
describes *our* model — provider, routing mode, runtime mode, base URL, temperature — to someone who
has not yet translated a single string. The measured data behind those choices (231 languages, four
model families, tiers, knockouts) is genuinely valuable, but it is presented as configuration instead
of as a recommendation.

Concretely, today a new user must:

1. discover the tool window at all (it exists, unannounced),
2. work out that a local Ollama daemon is required, and start one,
3. know that `translategemma:12b` and `index-translate:9b` are the two models the product is tuned for,
4. decide between three routing modes and three runtime modes,
5. pull ~14.5 GB of models with no progress beyond a label,
6. add target languages through a dialog that assumes they already know which languages to want.

Every one of those is a place to abandon. **Small hybrid should not be one of five options — it should
be the product**, with the other modes as explicit overrides for people who know why they want them.

## Decisions this design takes

| # | Decision | Rationale |
| --- | --- | --- |
| D1 | **Hugging Face is removed entirely.** | 66 references across 5 files for a path that sends project strings to a remote service. Local-only is the product's distinguishing claim; keeping a remote escape hatch contradicts the onboarding message "nothing leaves your machine". |
| D2 | **Small hybrid is the default and the recommended path.** | 12B + 9B per language, never loads a 27B/35B, fits a 16 GB machine. It is the configuration the evaluation actually supports per language. |
| D3 | **Hardware is a gate, not a guideline: 16 GB RAM and 20 GB free disk, or nothing.** | No silent fallback preset. Below the requirement the tool refuses and says what is missing. A degraded configuration that produces weak translations under our name is worse than a clear refusal. |
| D4 | **Onboarding auto-opens a wizard, with no banner nagging afterwards.** | Operator decision. The wizard opens the first time the tool window is used. If it is closed early, the *empty state* carries the next step instead of a banner — see the risk note in Part 2. |
| D5 | **Settings describe consequences, not mechanisms.** | "Runs 9B and 12B, picks the better one per language, never loads a heavy model" beats three radio buttons labelled with enum names. |
| D6 | **Nothing new is locked behind the wizard.** | Every step must be reachable later from settings. Onboarding is a shortcut through the same actions, never a separate code path. |

---

## Part 1 — What the product is now

One sentence the whole UI should be consistent with:

> **LocalizePipe translates your app's strings with local AI models, picks the best one per language
> from measured data, and never sends your text anywhere.**

Three consequences that drive the rest:

- There is exactly **one provider**. Any UI that offers a choice of provider is a lie after D1.
- There is exactly **one recommended configuration**, and it is a *bundle* (two models + a routing
  policy), not a dropdown of 231 languages or four model families.
- The value the user is buying is **per-language quality decisions they cannot make themselves**. That
  is what the language list and the evidence dialog are for, and onboarding should end there.

---

## Part 2 — Onboarding, end to end

### Surface

A modal wizard, six short pages, **auto-opened** the first time the tool window is used. Once per
installation, never per project.

### State machine (persisted in plugin state)

```
NEW ──▶ WELCOME ──▶ HARDWARE ──▶ MODELS ──▶ VERIFY ──▶ LANGUAGES ──▶ DONE
          │            │            │           │            │
          └────────────┴────────────┴───────────┴────────────┘
                       any step may be abandoned; the
                       banner resumes at the first incomplete step
```

`onboardingCompletedAt` (timestamp) and `onboardingDismissedAt` are stored. A dismissed banner is
replaced by a single unobtrusive "Finish setup" action in the tool window toolbar — never a nag dialog.

### Steps

**1. Welcome** — what it does, in three lines, no jargon:

```
LocalizePipe
Translate your app's strings with local models.

 • Runs on your machine — nothing is uploaded.
 • Picks the better model per language from measured results.
 • Writes directly into your values-* / composeResources folders.

                                        [ Not now ]  [ Get started ]
```

**2. Hardware** — the only step that can block. Detect: RAM, free disk, whether Ollama answers at the
configured base URL, and which catalog models are already installed.

```
Checking your machine…

  Ollama            ✓ running (0.40.7)
  Memory            31 GB      (16 GB required)
  Free disk         126 GB     (20 GB required)
  Setup             Small hybrid — 9B + 12B

  Two models, about 14.5 GB. Picks the better one per language.

                                        [ Back ]  [ Continue ]
```

Failure branches, each with one action:

| state | message | action |
| --- | --- | --- |
| Ollama not reachable | "LocalizePipe needs Ollama running locally." | `Install Ollama` (opens site) / `Retry` |
| Reachable, no models | "Ollama is running. The models are not downloaded yet." | Continue to step 3 |
| RAM < 16 GB | "LocalizePipe needs 16 GB of memory. This machine has 8 GB, so it cannot run the models we ship." | Close (no continue) |
| Disk < 20 GB free | "Not enough space: 14.5 GB of models plus headroom is needed, 4.1 GB is free." | Close (no continue) |

The gate is enforced, not advisory: no "continue anyway", no reduced preset. The requirement is stated
on the tool window's empty state too, so the limit is visible before setup is attempted.

**3. Models** — the only long step. One list, one button, real progress.

```
Models to download

  index-translate:9b      6.4 GB   ████████████░░░░░  68%   12.4 MB/s
  translategemma:12b      8.1 GB   waiting
  ─────────────────────────────────────────────────────────────
  Total 14.5 GB · 126 GB free

  [ Download both models ]   [ Skip for now ]
```

Rules: **one click downloads both models** (operator decision) — the pair is the recommended configuration,
so asking the user to choose between two files they cannot evaluate is a decision without information.
Downloads still run sequentially (VRAM policy), progress is per model *and* overall, cancel leaves
already-downloaded layers on disk so Ollama resumes, and re-entering the step shows what is missing.
"Skip for now" is allowed and the empty state asks for it later — it must never silently produce a broken
first translation.

**4. Verify** — prove it works before the user meets a real project. A built-in sample string, one
target language (the machine's own UI language if we can map it, otherwise `de`), the real pipeline:

```
Try it
  Source   "Settings"
  Target   German
  Result   "Einstellungen"          1.2 s · 9B

  [ Translate again ]  [ Looks right ]
```

Failure here is the single most useful diagnostic in the product: it says whether the problem is the
daemon, the model, or the string. Every failure must name which.

**5. Languages** — this is where the measured data earns its keep, and where onboarding becomes
project-specific.

```
Which languages does this project need?

  Detected in project   de, fr
  Suggested from data   de · Good      fr · Not measured
  Add language…         [ 231 languages, searchable ]

  ▸ de   German         Good (12B 7.9 / 9B 7.4)      ✓ will translate
  ▸ fr   French         Not measured                  ✓ best effort, 9B
```

Measured tiers appear here for the first time, as *recommendations*, never as blocks. A language the
data says is bad says so plainly and still lets the user proceed — with the per-language reason carried
into the tool window row.

**6. Done** — one line and a door:

```
You're set up. Small hybrid, 2 models, 2 languages.

[ Open LocalizePipe ]
```

### When the wizard is closed early

Operator decision: no banner. The wizard auto-opens, and if it is abandoned the *empty state* of the
tool window carries the same information, in the place the user is already looking:

```
  No models installed yet.
  LocalizePipe needs the 9B and 12B models (about 14.5 GB) before it can translate.

  [ Open setup ]        [ Settings ]
```

**Risk accepted, stated plainly:** without a banner, a user who closes the wizard mid-way may never
finish. The empty state mitigates it because an unconfigured tool window cannot silently look "done" —
it has no rows to show. `Finish setup` stays in the toolbar so the wizard is always one click away.

---

## Part 3 — Settings, redesigned

### Shape

One plugin page with four short sections and a collapsed Advanced group. The provider concept is gone.

```
Settings ▸ Tools ▸ LocalizePipe (plugin-wide)

  This machine       31 GB memory · 126 GB free — meets the 16 GB / 20 GB requirement

  Translation quality
    (•) Small hybrid  [recommended]   9B + 12B, best per language, never heavy.  14.5 GB
    ( ) Extended hybrid        Adds 27B and 35B for the languages where they win.  up to 47 GB

    Will run:  index-translate:9b · translategemma:12b

  Models
    index-translate:9b      installed · 6.4 GB · tuned here (num_gpu 999)     [ Remove ]
    translategemma:12b      installed · 8.1 GB                               [ Remove ]
    translategemma:27b      not installed · 17.4 GB                          [ Download ]
    index-translate:35b     not installed · 22.3 GB                          [ Download ]

  Languages
    de   German      Good      12B 7.9 / 9B 7.4     steering: supplied      [ Details ]
    fr   French      —         never measured       steering: supplied      [ Details ]
    …                                                                        [ Add language ]

  Test
    "Settings" → German                                     [ Translate ]  Einstellungen · 1.2 s

  ▸ Advanced
      Connection     Ollama base URL  http://127.0.0.1:11434
                     Runtime         [ Auto (Ollama decides) | CPU only | GPU preferred ]
      Routing        Single model — one model for everything (a quality choice, not a hardware workaround)
      Generation     Temperature 0.1 · Timeout 45 s · Retries 1 · Remove trailing "."
      Quality        [ ] Allow translating languages measured below the quality bar
```

Project-scoped page stays separate and keeps only what is genuinely per project: scan scope, source
locale, source-change markers.

### What moves, and why

| today | after | why |
| --- | --- | --- |
| Provider combo | **deleted** | One provider (D1). |
| HF base URL / model / token | **deleted** | D1; also removes a secret-bearing field entirely. |
| Routing mode combo with enum names | three labelled choices with consequences and a size | D2/D5. |
| Ollama model combo + availability label + pull button | Models section: one row per family, state and action inline | The combo asked the user to pick one model when the product's value is picking per language. |
| Runtime mode | Advanced ▸ Connection | Correctly an override, not a decision. |
| RAM guidance paragraph (6 lines) | one line under Translation quality: "14.5 GB — fits this machine" | Guidance belongs next to the choice it justifies. |
| Test panel | Test section, unchanged behaviour | It is the best support tool we have; keep it, but stop making it the third thing on the page. |
| Allow-below-bar checkbox | Advanced ▸ Quality | It is an override with a quality warning; it should not compete with the default. |

---

## Part 4 — Removing Hugging Face

Surface: 66 references across `LocalizePipeSettingsConfigurable`, `TranslationSettingsService`,
`TranslateGemmaSizingGuide`, `LocalAiTranslationService`, plus tests.

Order of work, so nothing is half-removed:

1. **State migration first.** `providerType` is persisted. Keep reading it once: any stored
   `HUGGING_FACE` becomes `OLLAMA`, and the one-time notification fires ("Hugging Face support was
   removed; LocalizePipe now uses local models only"). Store a `providerMigratedAt` marker so it happens
   once, not on every load.
2. **Request path.** `requestHuggingFace` and its retry branch go; `LocalAiTranslationService` keeps one
   provider path. `providerType` disappears from the payload decision.
3. **Sizing guide.** `recommendedModelId(providerType, size)` loses its provider parameter; HF repo ids
   disappear from the display strings.
4. **Settings UI.** Fields deleted, not hidden.
5. **Tests.** `TranslationSettingsServiceTest` loses its HF cases; the render gallery loses the HF page
   and gains the new sections. `InstalledModelsTest`/`ModelRoutingTest` references are fixture names
   (`hf.co/...` tags) — those stay: they are about Ollama tags, not the provider.

Risk to state plainly: a user who chose HF loses their configured path. The migration notice is the
whole apology; there is no fallback, which is the point.

---

## Part 6 — Remote Ollama (deferred, still in scope)

A later stage, but the design must not paint us into a corner now.

**What already exists:** everything goes through `settings.ollamaBaseUrl()`, so pointing the plugin at
another host is a configuration change, not a rewrite. `/api/tags`, `/api/show`, `/api/ps` and the pull
endpoint all work against a remote daemon; the tuned-tag preference (num_gpu, num_ctx) is read from the
*server's* Modelfiles and stays correct.

**What the gate becomes.** 16 GB RAM and 20 GB disk describe *this* machine and cannot be detected on
another one. For a remote endpoint the gate changes shape: the endpoint must answer, report a version we
support, and already hold the required models — a remote host cannot be asked whether it has 16 GB, so we
do not pretend to know. The wizard then says "using the server at 192.168.1.50; requirements are that
host's responsibility", and the Models step offers to pull *to the server*.

**Constraints to respect in the UI:**

- Plain HTTP with no authentication. A non-loopback endpoint is a LAN-only arrangement and the UI must say
  so rather than implying security we do not have.
- **Residency works remotely.** `unload(baseUrl, tag, timeout)` already posts `keep_alive: 0` to
  `/api/generate` and is parameterised by base URL; `/api/ps` is the server's own view. So we can observe
  and evict models on the remote host exactly as locally. Two caveats: the daemon must accept remote
  connections (`OLLAMA_HOST=0.0.0.0`), and an unload fails silently if the host is unreachable mid-run —
  that must be logged and surfaced, not swallowed. "Model X is resident" becomes a claim about *that*
  host.
- Download progress for a remote pull is the server's download, not ours; latency and throughput will be
  the LAN's.
- Failure text must distinguish "server unreachable" from "server reachable, model missing" — the current
  error path already separates these, keep it.

**Where it lands in the UI:** the *first* screen, not only Advanced. The wizard's hardware step offers the
machine choice up front:

```
Where should the models run?

  (•) This machine                 31 GB memory · 126 GB free — meets 16 GB / 20 GB
  ( ) Another machine on my network
      http://192.168.1.50:11434     [ Test connection ]
      Server: Ollama 0.40.7 · 9B installed · 12B missing · 26 ms
```

Choosing a remote host switches the step from *detection* to *verification*: we can prove the endpoint
answers, its version, which models it holds and the latency; we cannot prove its memory or disk, and must
say so. The Models step then pulls to that server. Advanced ▸ Connection keeps the same field plus
`Test connection`, so the choice is editable later.

Deliberately not decided yet: whether remote mode is a separate routing mode or an endpoint setting. It
should stay an endpoint setting — routing answers "which model", not "which machine".

## Part 7 — File-level implementation plan

Each phase is one commit, reviewable on its own, and leaves the suite green.

### Phase 1 — Remove Hugging Face (no UI change yet)

| file | change |
| --- | --- |
| `settings/TranslationSettingsService.kt` | Delete `TranslationProviderType`. Add `providerMigratedAt` state key. On load: if the stored provider was `HUGGING_FACE`, rewrite to local and set the marker once. Delete `huggingFace*` state, `defaultOllamaModelForMachine` keeps its RAM lookup. |
| `settings/TranslateGemmaSizingGuide.kt` | `recommendedModelId(size)` loses the provider parameter; HF repo strings leave the guidance text. |
| `translation/service/LocalAiTranslationService.kt` | Delete `requestHuggingFace` and the provider branch in `translateWithRetry`; `resolveInstructions`, batch lifecycle and routing untouched. |
| `settings/LocalizePipeSettingsConfigurable.kt` | Delete the provider combo, HF panel and their `isModified`/`apply`/`reset` lines. |
| `test/.../TranslationSettingsServiceTest.kt`, `TranslateGemmaSizingGuideTest.kt`, `SettingsPanelRenderTest.kt` | Drop HF cases; the render test loses its HF page and keeps one Ollama page. |
| new `test/.../ProviderMigrationTest.kt` | A stored `HUGGING_FACE` loads as local, sets the marker once, and a second load changes nothing. |

### Phase 2 — Hardware gate and the single preset

| file | change |
| --- | --- |
| new `settings/HardwareRequirements.kt` | Constants (16 GB memory, 20 GB free disk, 14.5 GB model total) and one function returning `Met` / `ShortOfRam(have, need)` / `ShortOfDisk(have, need)` with the user-facing sentence attached to each case. |
| `settings/TranslationSettingsService.kt` | `routingMode` defaults to `SMALL_HYBRID` unconditionally; the "manual model ⇒ SPECIFIC" inference goes. Single-model becomes an explicit stored choice, reachable only from Advanced. |
| `ui/toolwindow/LocalizePipeToolWindowController.kt` | Refuse to start a run when the gate fails, with the gate's sentence on the status line and on every row's message; do not silently translate. |
| new `test/.../HardwareRequirementsTest.kt` | 16 GB / 20 GB boundaries, 15.9 GB refused, 19.9 GB disk refused, and the wording of each refusal. |

### Phase 3 — Settings rebuild

| file | change |
| --- | --- |
| `settings/LocalizePipeSettingsConfigurable.kt` | Split into `TranslationQualitySection`, `ModelsSection`, `LanguagesSection`, `TestSection`, `AdvancedSection` (private classes in one file or a small package). Every control keeps its existing persistence path; only the layout and copy change. |
| `settings/ModelStatusPresenter.kt` (new) | Turns `InstalledModels` + `OllamaModelProfile` into the row text: installed/not, size, "tuned here (num_gpu 999)". Reused by the wizard's Models step. |
| `test/.../SettingsPanelRenderTest.kt` | Render the new page for both routing choices and with models installed / missing. |

### Phase 4 — Onboarding wizard

| file | change |
| --- | --- |
| new `onboarding/OnboardingState.kt` | `Stage` enum (NEW, WELCOME, HARDWARE, MODELS, VERIFY, LANGUAGES, DONE), `nextIncomplete()`, persistence keys, and the rule that a completed step is never re-shown. Pure, no UI. |
| new `onboarding/HardwareProbe.kt` | Reads RAM, free disk, `/api/version`, `/api/tags`; returns a `HardwareReport` the HARDWARE and MODELS steps render. No decisions. |
| new `onboarding/ModelDownloader.kt` | Wraps `pullWithProgress` for the recommended pair, sequential, cancel-safe, progress callbacks with per-model and total bytes. |
| new `onboarding/OnboardingWizard.kt` | `DialogWrapper` + `CardLayout`, one panel per stage, Back/Next driven by `OnboardingState`. |
| new `onboarding/steps/*.kt` | `WelcomeStep`, `HardwareStep`, `ModelsStep`, `VerifyStep`, `LanguagesStep`, `DoneStep`. Each takes a narrow callback interface so it can be rendered in isolation. |
| new `ui/actions/OpenSetupAction.kt` | Toolbar "Finish setup"; also the empty state's button. |
| `ui/toolwindow/LocalizePipeToolWindowController.kt` | Open the wizard once when the tool window is first shown and `stage != DONE`; expose `openSetup()` for the action. |
| `plugin.xml` | Register the action in the tool window toolbar group; no `postStartupActivity` — the trigger is the tool window, not IDE start. |
| new `test/.../OnboardingStateTest.kt` | Resume from every stage; a completed step is skipped; dismissal leaves the stage unchanged. |
| new `test/.../OnboardingRenderTest.kt` | Render all six steps through the platform harness, as `SettingsPanelRenderTest` does. |

### Phase 5 — Empty state and gate copy

| file | change |
| --- | --- |
| `ui/swing/LocalizePipeSwingPanel.kt` | Empty state variants: no models, models but no languages, gate failed with the reason. One primary action each. |
| `.pi/ui` gallery | Scenarios for all three, looked at before the commit. |

### Phase 6 — Language step wiring

| file | change |
| --- | --- |
| `onboarding/steps/LanguagesStep.kt` | Reuses `LanguageRecommendationRegistry` and `LanguageEvidenceReport` for tiers; searchable add over 231 languages; writes the same project settings `AddLanguageDialog` writes. |
| `test/.../OnboardingRenderTest.kt` | Render with 0, 2 and 231 languages. |

### Phase 7 — Remote Ollama (deferred)

Not built now. Two things in phases 1–6 keep it possible: the gate is one object
(`HardwareRequirements`) that a remote-verification path can replace, and every Ollama call already takes
`baseUrl`.

### Definition of done for the whole rework

- A fresh install on a qualifying machine reaches a successful translation without opening Settings.
- A non-qualifying machine is refused with a sentence naming the missing resource, and cannot translate.
- No code path references Hugging Face; a stored HF configuration migrates silently once.
- Settings shows two routing choices, four model rows, the language list, the test panel, and one collapsed
  Advanced group.
- Every screen in the wizard has a render scenario in `.pi/ui` that was looked at.

## Part 5 — How this gets built, and how it gets verified

| phase | content | verification |
| --- | --- | --- |
| 1 | Remove HF: migration, request path, sizing, settings fields, tests | Full suite; `SettingsPanelRenderTest` no longer renders an HF page; manual migration test with a stored HF value. |
| 2 | Defaults: small hybrid is the only automatic preset; explicit `routingMode` independent of model selection; hardware gate enforced | `SeverityFamilyScopeTest`, `ModelRoutingTest`; a test that a fresh state on 16 GB yields small hybrid and that 8 GB or 15 GB free disk is **refused with a reason**, not downgraded. |
| 3 | Settings rebuild: four sections + Advanced | Render every section through `.pi/ui` and look at it; assertions on section order and that no HF control exists. |
| 4 | Wizard: six steps, state machine, hardware detection, model download with progress | Each step rendered via the platform harness (`SettingsPanelRenderTest` pattern); a state-machine test for resume paths; a failure-path test per row of the failure table. |
| 5 | Checklist banner + "Finish setup" action | Rendered in the gallery in each of its three states. |
| 6 | Language step wiring: detected locales, measured tiers, searchable add | Render with 0, 2 and 231 languages. |
| 7 | **Deferred:** remote Ollama — machine choice on the first screen, `Test connection`, remote pull, remote unload, gate reworded, LAN warning | Deferred by operator decision. Constraints recorded in Part 6 so phases 1–6 do not preclude it; the unload path already works remotely today. |

The `.pi/ui` toolkit is the verification loop throughout: every new screen gets a scenario, and I look at
it before claiming it works. That is now cheap, and the last two rounds proved it catches things
assertions cannot (raw enum names, an unmasked token, a tree collapsed to one row).

---

## Answers (2026-11-19)

1. **First run:** auto-open the wizard. No banner; the empty state carries an abandoned setup.
2. **Downloads:** one click for both models.
3. **Single model:** Advanced only. Machines below 16 GB still *receive* that preset automatically, but it
   is not presented as a peer of the two hybrids.
4. **Test translation:** stays in settings, unchanged.

Amended 2026-11-19: **there is no hardware fallback at all.** 16 GB RAM and 20 GB free disk are a hard
requirement; below either, the wizard cannot continue and the tool window states the requirement instead
of translating. Single-model mode remains in Advanced as a quality choice for machines that already meet
the gate, never as a way around it.
