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

## Part 2 — The wizard, specified

### 2.1 Shape and lifetime

`DialogWrapper`, modal, `CardLayout`, **760×560**, resizable, no page scrolling (each page must fit; if it
does not, the page is wrong). One card per stage.

- Opens automatically **once per IDE installation**, when the tool window first becomes visible and the
  stored stage is not `DONE`.
- Once per installation, not per project. The **Languages** page applies to the project that triggered the
  wizard; other projects reach languages from the tool window's empty state.
- After `DONE`, the toolbar action is **Setup…** and opens Settings. The wizard does not become a settings
  editor.

### 2.2 Step contract

Every page implements one interface, so the wizard shell holds no page-specific logic:

```kotlin
interface OnboardingStep {
    val stage: Stage
    fun title(): String                  // "Models"
    fun subtitle(): String               // one sentence, plain language
    fun content(): JComponent
    fun primaryLabel(): String           // "Download both models" / "Continue"
    fun onEnter(context: WizardContext)  // start probes; must not block the EDT
    fun canLeave(): Boolean              // pure UI validation only
    fun onLeave(context: WizardContext): Commit // Ok | Blocked(sentence)
    fun onCancel(context: WizardContext) // stop in-flight work only
}
```

Rules that keep it testable:

- **Pages never write settings.** They return a `Commit`; the wizard applies it through the two state
  services. One write point, one place to test.
- **No blocking work on the EDT.** Probes and downloads run on `AppExecutorUtil` and post back; while a
  page is busy its primary button is disabled and says what it is doing.
- **`canLeave()` is UI-only.** Gates (hardware, models present) are enforced in `onLeave`, so the rule lives
  next to the sentence that explains it.

### 2.3 State machine and persistence

Seven pages. **The required model set is a function of the operating mode**, so the mode is chosen before
any page may name a model, a size or a disk requirement.

| stage | prerequisite to enter | committed on leaving | resume behaviour |
| --- | --- | --- | --- |
| `WELCOME` | — | nothing | always safe |
| `TARGET` | — | `setupTarget` (LOCAL/REMOTE), `ollamaBaseUrl` | re-probes the daemon only |
| `MODE` | target reachable | `routingMode` (small hybrid, extended) | keeps the choice |
| `MODELS` | mode chosen | nothing (pulls are their own effect) | recomputes the set from the mode |
| `VERIFY` | the mode's models present, or explicit skip | `onboardingVerifyPassedAt` | re-runs if not passed |
| `LANGUAGES` | project open | project language settings | keeps prior selection |
| `DONE` | verify passed or skipped | `onboardingCompletedAt` | never re-entered automatically |

Stored keys: `onboardingStage`, `onboardingCompletedAt`, `onboardingVerifyPassedAt`, `setupTarget`,
`ollamaBaseUrl`, `routingMode`. Ordered by dependency, so a resumed run re-enters at the first stage whose
output is not committed — `nextIncomplete()` is pure logic with its own test.

Two rules that follow from the ordering, and that the earlier draft broke:

- No page before `MODE` names a model, a model size, or a free-disk figure, **and no page before `MODE`
  evaluates a requirement**. 14 GB RAM and 15 GB disk are Small Hybrid's requirements; evaluating them
  before the mode exists is presuming the answer. Page 2 reports only whether a daemon answers.
- No page before `MODELS` claims a model is missing or installed. "Installed" is only meaningful against
  the set the chosen mode requires.

### 2.4 The pages

**1 · Welcome** — commits nothing.

```
Welcome to LocalizePipe.
This plugin helps you to translate your app in many languages.

During development multiple local LLMs were evaluated for their
output quality and consistency.
A proper system prompt and custom language-specific steering
messages were created, lifting the quality of the output.
Placeholders in messages are preserved as well as possible.
Please note that for languages with limited popularity output
quality might vary.

On the following pages you will be able to select the operating
mode for this plugin.
```

Operator copy. Two typographical corrections applied at the operator's request — *consistence* ->
*consistency*, and *steering message were* -> *steering messages were*. Wording is otherwise verbatim,
including "languages with limited popularity".

`Not now` closes the wizard; the tool window empty state carries the requirement, and the toolbar
`Finish setup` reopens at `nextIncomplete()`.

**2 · Operation Mode** — where the models run. This page evaluates **no requirements at all**.

```
Operation Mode.
Where should the local models run?

To simplify operations we rely on an Ollama instance hosting the models.
Where would you like to install and run Ollama?

Please note that the execution of LLMs can be compute intensive.
A minimum of 16GB system OR GPU RAM is required.

  (•) Local     Ollama 0.40.7, answering on 127.0.0.1:11434

  ( ) Remote
      [ http://192.168.1.50:11434          ]  [ Test ]
      Ollama 0.40.7 · 26 ms
```

The page answers exactly one question: *is there an Ollama we can talk to, and is it here or elsewhere?*
The only state it reports is that daemon's presence, because the install guide needs it.

**The `16GB system OR GPU RAM` sentence is operator copy, not a check.** Nothing on this page is compared
with this machine: no memory figure, no disk figure, no verdict, no blocking. `Continue` is enabled whenever
the chosen endpoint answers — that is the whole condition.

| state | shown under the option | `Continue` |
| --- | --- | --- |
| local daemon answering | `Ollama 0.40.7, answering on 127.0.0.1:11434` | enabled |
| local daemon missing | install guide, steps 1–3 | disabled until it answers |
| remote answering | `Ollama 0.40.7 · 26 ms` | enabled |
| remote unreachable | `No answer from 192.168.1.50:11434.` | disabled |

Local with Ollama missing — the install guide:

```
  (•) Local
      Ollama not detected — follow these steps:

      1  Download and run the installer
         Windows   [ ollama.com/download/windows ]
         macOS     [ ollama.com/download/mac ]
         Linux     curl -fsSL https://ollama.com/install.sh | sh
                                      [ Copy ]

      2  Leave the installer running. Ollama starts in the tray and
         listens on http://127.0.0.1:11434 — no configuration.

      3  Verify here:                      [ Check again ]
```

`Check again` stays a button **here and only here**, because a daemon appearing is an event the user causes
and awaits, not a number that drifts.

**3 · Operating mode** — the first page that evaluates a requirement, because it is the page that creates
one. It states **which Ollama mode is in force**, since that decides whether limits are evaluated at all.

### Local: limits enforced, chips on the options

```
How should LocalizePipe choose models?

Not all LLMs are equally good in all languages.
During evaluation it was found that a combination of TranslateGemma and
Index-Translate yields the best result.
These LLMs are available in multiple variants.

  Ollama mode: Local · 127.0.0.1:11434

  (•) Small Hybrid (sweet spot, 16GB RAM, recommended)
      TranslateGemma:12B and Index-Translate:9B cover a lot of
      languages, while not being modest with resources.
      - 14GB RAM ✅ - 15GB disk ✅

  ( ) Extended Hybrid (32GB+ RAM required)
      Adds TranslateGemma:27B and Index-Translate:35B to make
      less covered languages viable and improve the output of
      other languages.
      - 30GB RAM ✅ - 55GB disk ✅
```

Operator copy verbatim. Two numbers are filled in, both measured rather than estimated:

| option | RAM | disk | why |
| --- | --- | --- | --- |
| Small Hybrid | 14 GB | 15 GB | 12B is 7.82 GB resident, plus OS and IDE headroom |
| Extended Hybrid | 30 GB | 55 GB | 35B is 22.3 GB resident, plus headroom |

Weights on disk: 9B 6.4, 12B 8.1, 27B 17.4, 35B 22.3 GB, from `/api/tags`. Disk figures are the two or four
files rounded up. **One model is resident at a time** — the chips describe a single model plus buffers, not
a sum.

The option label still says `16GB RAM` because that is operator copy; the chip says `14GB`, which is the
measured floor the check uses. Where they differ, the chip is the truth and the label is the recommendation.

### Local where a mode does not fit

```
  Ollama mode: Local · 127.0.0.1:11434

  ( ) Small Hybrid (sweet spot, 16GB RAM, recommended)
      TranslateGemma:12B and Index-Translate:9B cover a lot of
      languages, while not being modest with resources.
      - 14GB RAM ✅ - 15GB disk ✅

  (•) Extended Hybrid (32GB+ RAM required)
      Adds TranslateGemma:27B and Index-Translate:35B to make
      less covered languages viable and improve the output of
      other languages.
      - 30GB RAM ❌ - 55GB disk ✅
```

- **The chips carry the whole verdict: ✅ or ❌, nothing else.** Every entry has its chips, so a red mark
  needs no explanation — `30GB RAM ❌` is not ambiguous, and a sentence repeating it is noise.
- The mode stays in the list, greyed, with its chips intact. It is never removed, and no extra text is added.
- **The block is the selection, not the button.** An unfit mode cannot be chosen, so `Continue` is enabled
  whenever something is selected. Disabling `Continue` on top of that would be a second lock on a door that
  never opens.
- If the stored mode no longer fits, the page falls back to the mode that does, silently — the chips explain
  why.
- **Nothing fits** is the one state where `Continue` is disabled, and it must not be a dead end. A warning
  box appears **below the selection**, carrying the whole message:

```
  Ollama mode: Local · 127.0.0.1:11434

  ( ) Small Hybrid (sweet spot, 16GB RAM, recommended)
      - 14GB RAM ❌ - 15GB disk ❌
  ( ) Extended Hybrid (32GB+ RAM required)
      - 30GB RAM ❌ - 55GB disk ❌

  +--------------------------------------------------------------+
  | ! Your machine sadly does not satisfy the LLM requirements.  |
  |   Please navigate back and choose a remote Ollama host which |
  |   has enough resources.                                      |
  +--------------------------------------------------------------+

                                     [ Back ]  [ Continue ]
```

  - The box is placed below the options, not above them: the marks explain themselves first, the box is the
    conclusion.
  - `Back` is the way out, exactly as the box says, and it is the only action. There is no "continue
    anyway" and no separate shortcut button — the sentence does the navigating.
  - The box carries a warning icon and a plain border; it is not a modal and does not steal focus.
  - Hardware gate remains absolute: a configuration below the floor is not offered, and polling clears the
    box by itself the moment both disk and memory qualify on this machine.
- Each chip carries a **tooltip** with the requirement and the measured value ("needs 30GB, this machine has
  16GB"). That keeps the figures available to assistive tech and to anyone who wants them, without printing
  them on the page.

### Remote: the same chips, without the marks

```
  Ollama mode: Remote · http://192.168.1.50:11434

  The remote machine must meet these requirements itself.
  This page only checks that the address answers.

  (•) Small Hybrid (sweet spot, 16GB RAM, recommended)
      TranslateGemma:12B and Index-Translate:9B cover a lot of
      languages, while not being modest with resources.
      - 14GB RAM - 15GB disk

  ( ) Extended Hybrid (32GB+ RAM required)
      Adds TranslateGemma:27B and Index-Translate:35B to make
      less covered languages viable and improve the output of
      other languages.
      - 30GB RAM - 55GB disk
```

No `ok`, no `short`, no colour — we cannot see that host's memory or disk, and a mark we cannot justify is
worse than no mark. Nothing is greyed in Remote either; capacity is the remote operator's business.

### The chips re-evaluate every 2 seconds — only when Local is in force

Cheap, drifting facts: one `FileStore.usableSpace`, one total-memory read. Polling runs while the page is
open, with no `Recheck` button, so a user who frees disk space watches `short` become `ok` and the mode
become selectable without touching anything.

- One timer per page, **stopped when the page is left or the wizard closes**.
- **In-flight guard** and a 2 s timeout per probe, so a slow filesystem cannot stack requests.
- **Only changed chips repaint**; text never re-wraps between states, so there is no flicker or jump.
- **No timestamps or counters** on screen; the page changes only when a fact changes.
- **Marks are icons only** (✅ / ❌), as the operator specified; the numbers live in the chip labels and the
  detail lives in tooltips, so nothing on the page needs to be read twice.
- If a transition changes what may be selected, the greying and the primary button update in the same pass.

**4 · Models** — the set is known now, and it comes from the committed mode. Nothing here is hardcoded.

### Local

```
Models
Small Hybrid needs two models, 14.5 GB in total.

  index-translate:9b       6.4 GB    installed
  translategemma:12b       8.1 GB    not installed

  - 15GB disk ✅

  [ Download missing ]                       [ Back ]  [ Continue ]
```

- Rows are derived from `routingMode`: Small lists two, Extended lists four and says 54.2 GB in total.
- `Continue` is disabled until every row reads `installed`. There is no `Skip for now` — the models are a
  hard requirement, and a wizard that lets the user leave with nothing installed has wasted their time.
  `Back` is available, so changing to a smaller mode is the way out.
- The disk chip is the same mark vocabulary as page 3, and it is the chip for **the whole set**, not per row.

Downloading:

```
  index-translate:9b       6.4 GB    installed
  translategemma:12b       8.1 GB    ████████████░░░░░  62%   12.4 MB/s

  - 15GB disk ✅

  [ Cancel download ]                        [ Back ]
```

- Sequential, one model at a time, as the VRAM policy requires; the second row stays `waiting` until the
  first completes.
- Per-row progress **and** throughput; the button owns the busy state and says `Cancel download`.
- Cancel stops after the current request. Completed layers stay on disk, so resuming later continues rather
  than restarting.
- `Back` is disabled while downloading; `Cancel download` is the way out.
- A finished row flips to `installed` in place and the label never reflows.

Disk short:

```
  index-translate:9b       6.4 GB    not installed
  translategemma:12b       8.1 GB    not installed

  - 15GB disk ❌

  [ Download missing ]                       [ Back ]  [ Continue ]
```

`Download missing` and `Continue` are both disabled; the red chip is the whole explanation, and freeing space
flips it without leaving the page.

### Remote

```
Models
Small Hybrid needs two models, 14.5 GB in total. They download to that host.

  index-translate:9b       6.4 GB    installed
  translategemma:12b       8.1 GB    missing

  [ Download missing ]                       [ Back ]  [ Continue ]
```

- **No disk chip.** The remote host's storage is not ours to read, and printing this machine's free disk next
  to a download that happens elsewhere would be a lie.
- The pull targets the configured base URL, so `Download missing` fills the remote host.
- Row state comes from that host's `/api/tags`, which is authoritative for what is really there.

**5 · Verify** — proves the pipeline with the real code.

```
  "Settings"  →  German

  Einstellungen                     1.2 s · index-translate:9b

  [ Translate again ]                                    [ Continue ]
```

Failure text names the layer, never "translation failed":

| cause | message |
| --- | --- |
| daemon gone | "Ollama stopped answering. Start it and try again." |
| model missing | the missing model's name, and which page installs it |
| model could not load | the daemon's allocation message, trimmed, plus "try CPU only in Advanced" |
| output rejected by validation | the validator's reason and the raw output side by side |

**6 · Languages** — the measured data appears for the first time.

```
  Detected in this project:  de, fr

  [x] de  German    Good          12B 7.9 · 9B 7.4
  [x] fr  French    not measured  best effort, 9B

  + Add language…   (searchable, 231)
```

Tiers are recommendations with numbers, never blocks. Commits project language settings.

**7 · Done** — commits `onboardingCompletedAt`.

```
  Ready. Small hybrid, 2 models, 2 languages.

  [ Open LocalizePipe ]
```


### 2.5 Cross-cutting rules

- **Cancel / Esc** stops in-flight work, commits nothing further, keeps what was already committed, and
  preserves `onboardingStage`, so reopening resumes.
- **Back** is always allowed except from `DONE`; it does not re-run committed effects, only probes.
- **One operation at a time.** The primary button owns the busy state and its own label (`Downloading… 42%`).
- **No dead ends.** Every blocked state has exactly one primary action and a route to Settings.
- **Failure names the layer**: daemon, model, disk, memory, string. Never a bare "failed".
- **Accessibility**: labels attached to controls, focus starts on the primary button, no status conveyed by
  colour alone (every coloured state also has words), mnemonics on the buttons.

### 2.6 Test matrix

| level | what |
| --- | --- |
| pure logic | `OnboardingStateTest`: resume from each stage, committed steps skipped, gate results (`Met`, `ShortOfRam`, `ShortOfDisk`) and their sentences, skip-models path. |
| parsing | `HardwareProbeTest` against captured `/api/version` and `/api/tags` payloads, plus unreachable and malformed cases. |
| downloader | `ModelDownloaderTest` with a fake progress source: sequential order, total accounting, cancel mid-model. |
| render | `OnboardingRenderTest` via the platform harness: seven happy pages **plus** gate-fail, daemon-down, partial-models and verify-fail = eleven PNGs, each looked at through `.pi/ui`. |
| manual | one end-to-end run on this machine, recorded in the plan's result log. |

### 2.7 Assumptions to correct if wrong

1. Closing mid-download **cancels** it; no background downloading after the wizard closes.
2. After `DONE`, the toolbar action opens Settings, not the wizard.
3. Skipping models is permitted, but the tool window refuses to translate and says which model is missing.
4. The Languages page applies only to the project that triggered the wizard.

## Part 3 — Settings, redesigned

### Shape

One plugin page with four short sections and a collapsed Advanced group. The provider concept is gone.

```
Settings ▸ Tools ▸ LocalizePipe (plugin-wide)

  This machine       31 GB memory · 126 GB free — meets the 16 GB / 20 GB requirement

  Translation quality
    (•) Small hybrid  [recommended]   9B + 12B, best per language, never heavy.  14.5 GB
    ( ) Extended hybrid        Adds 27B and 35B for the languages where they win.  about 54 GB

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

## Part 5 — How this gets built, and how it gets verified

| phase | content | verification |
| --- | --- | --- |
| 1 | Remove HF: migration, request path, sizing, settings fields, tests | Full suite; `SettingsPanelRenderTest` no longer renders an HF page; manual migration test with a stored HF value. |
| 2 | Defaults: small hybrid is the only automatic preset; explicit `routingMode` independent of model selection; hardware gate enforced | `SeverityFamilyScopeTest`, `ModelRoutingTest`; a test that a fresh state on 16 GB yields small hybrid and that 8 GB or 15 GB free disk is **refused with a reason**, not downgraded. |
| 3 | Settings rebuild: four sections + Advanced | Render every section through `.pi/ui` and look at it; assertions on section order and that no HF control exists. |
| 4 | Wizard: seven steps, state machine, daemon detection, mode selection, model download with progress | Each step rendered via the platform harness (`SettingsPanelRenderTest` pattern); a state-machine test for resume paths; a failure-path test per row of the failure table. |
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

Amended 2026-11-19: **there is no hardware fallback at all.** 14 GB RAM and 15 GB free disk (30 GB / 55 GB for Extended) are a hard
requirement; below either, the wizard cannot continue and the tool window states the requirement instead
of translating. Single-model mode remains in Advanced as a quality choice for machines that already meet
the gate, never as a way around it.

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

**Where it lands in the UI:** the *first* screen, not only Advanced. The wizard's operation-mode step offers the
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

## Defects found by the reinstall E2E (2026-11-20)

The 9B was backed up, deleted (all three spellings), and reinstalled through the plugin's own pull
path. Evidence: `build/tmp/model-reinstall-e2e.txt`, test `ModelReinstallLiveTest` (opt-in).

What worked: missing model detected, routing fell back to `translategemma:12b` for `hi`, the pull path
reported progress, and after reinstall `hi` routed back to `index-translate-9b` and translated
"Settings" to `सेटिंग्स` through `translateRows`.

**Defect 1 — the catalog tag is not pullable upstream.** `index-translate:9b` exists only on machines
where someone created it; the downloadable artefact is `hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M`.
A clean machine answers `pull model manifest: file does not exist`. Both the settings pull button and
page 4's `Download missing` use the catalog tag, so onboarding on a fresh machine fails at exactly the
step that must not fail.

**Fixed 2026-11-20.** The generated catalog now carries `installReference` per family, derived in
`generate_routing_kotlin.js` (registry families install by tag, `index-translate` installs from
`hf.co/<hfRepoId>:Q4_K_M`), and the settings pull uses it. Guarded by `ModelInstallReferenceTest`.
Page 4 must use the same field.

The mapping, and why it belongs in phase 1 because page 4 depends on it:

| family | registry tag | install reference |
| --- | --- | --- |
| `translategemma:*` | `translategemma:12b` | the tag itself |
| `index-translate:*` | none | `hf.co/<hfRepoId>:Q4_K_M` |

The generated catalog needs an `installReference` field (exporter change, `generate_routing_kotlin.js`),
the pull call sites need to use it, and the UI keeps printing the friendly tag while pulling the
reference that exists.

**Finding 2 — after a clean install the called tag is the HF spelling.** `tagFor` correctly returns
`hf.co/IndexTeam/...:Q4_K_M`, and `familyForTag` maps it back to the family, so templates and labels
stay right. The UI must not claim `index-translate:9b` is installed when the tag that exists is the HF
one; the Models section should print the reference actually present.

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
| new `settings/HardwareRequirements.kt` | Per-mode constants: Small Hybrid 14 GB memory / 15 GB disk; Extended Hybrid 30 GB / 55 GB. Values are measured (12B resident 7.82 GB, 35B 22.3 GB) rather than derived. One function per mode returning `Met`, `ShortOfRam(have, need)` or `ShortOfDisk(have, need)`, each carrying its user-facing sentence. |
| `settings/TranslationSettingsService.kt` | `routingMode` defaults to `SMALL_HYBRID` unconditionally; the "manual model ⇒ SPECIFIC" inference goes. Single-model becomes an explicit stored choice, reachable only from Advanced. |
| `ui/toolwindow/LocalizePipeToolWindowController.kt` | Refuse to start a run when the gate fails, with the gate's sentence on the status line and on every row's message; do not silently translate. |
| new `test/.../HardwareRequirementsTest.kt` | Both modes at their boundaries: 13.9 GB refused for Small, 29.9 GB for Extended, 14.9 GB / 54.9 GB disk refused, plus the `short` chip wording. |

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
| new `test/.../OnboardingRenderTest.kt` | Render all seven steps through the platform harness, as `SettingsPanelRenderTest` does. |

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

