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
| D3 | **Hardware is advice, not a gate.** | Amended 2026-11-20 by operator decision. Requirements are measured and shown as chips with a warning; the user may proceed. Detection can be wrong on unusual setups — a machine that fails the probe sometimes runs the models fine — so a red mark must never be the thing that stops the product. No silent fallback preset: the warning names the mode and the consequence, and the user chooses. |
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

`DialogWrapper`, modal, `CardLayout`, **860×660**, resizable, no page scrolling (each page must fit; if it
does not, the page is wrong). One card per stage.

- Opens automatically **once per IDE installation**: when the tool window first becomes visible, the stored
  stage is not `DONE`, and `onboardingAutoOpenedAt` is unset. That timestamp is written on the first
  automatic show, so `Not now` is honoured for good; the toolbar `Finish setup` is the only way back in.
- Once per installation, not per project. The **Languages** page applies to the project that triggered the
  wizard; other projects reach languages from the tool window's empty state.
- After `DONE`, the toolbar action is **Setup…** and opens Settings. The wizard does not become a settings
  editor.

### 2.2 Step contract

Every page implements one interface, so the wizard shell holds no page-specific logic:

```kotlin
interface OnboardingStep {
    val stage: Stage
    fun title(): String                  // "Models"; may be empty when the copy is the title
    fun subtitle(): String               // one sentence, or empty; never two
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
- **Gates live in `canLeave()`.** Every block in this design is a disabled primary button plus the mark or
  sentence beside it, which is `canLeave()` by definition. A mark beside an **enabled** primary (page 3's chips)
  is not a gate and must never be routed through `canLeave()`. `onLeave` returning `Blocked` is a defensive
  branch that no page in this design produces; it exists so a future page cannot skip the check silently.

### 2.3 State machine and persistence

Nine pages. **The required model set is a function of the operating mode**, so the mode is chosen before
any page may name a model, a size or a disk requirement.

| stage | prerequisite to enter | committed on leaving | resume behaviour |
| --- | --- | --- | --- |
| `WELCOME` | — | nothing | always safe |
| `TARGET` | — | `setupTarget` (LOCAL/REMOTE), `ollamaBaseUrl` | re-probes the daemon only |
| `MODE` | target reachable | `routingMode` (small hybrid, extended) | keeps the choice |
| `MODELS` | mode chosen | nothing (pulls are their own effect) | recomputes the set from the mode |
| `VERIFY` | every model the mode needs is installed | `onboardingVerifyPassedAt` | re-runs if not passed |
| `LANGUAGES` | project open | project language settings | keeps prior selection |
| `FILES` | — | nothing (informational) | skipped once `onboardingExplainedAt` is set |
| `CONTEXT` | — | `onboardingExplainedAt` | the last informational page, so it completes both |
| `DONE` | verify passed | `onboardingCompletedAt` | never re-entered automatically |

Stored keys: `onboardingStage`, `onboardingAutoOpenedAt`, `onboardingCompletedAt`,
`onboardingVerifyPassedAt`, `onboardingExplainedAt`, `setupTarget`, `ollamaBaseUrl`, `routingMode`. Ordered by dependency, so a resumed run re-enters at the first stage whose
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

`Not now` closes the wizard permanently for this installation (`onboardingAutoOpenedAt` is set). What
replaces it depends on the tool window:

- **Empty project** — the empty state carries the requirement and an `Open setup` button.
- **Project that already has rows** — the table is populated, so there is no empty state to speak through.
  The only affordance is the toolbar's `Finish setup`, which reopens at `nextIncomplete()`.

That asymmetry is the accepted risk of dropping the banner: a user with an existing project who dismisses
the wizard has one unobtrusive button and no other prompt. Recorded here because D4 relies on this note.

**2 · Operation Mode** — where the models run. This page evaluates **no requirements at all**.

```
Operation Mode.
Where should the local models run?

To simplify operations we rely on an Ollama instance hosting the models.
Where would you like to install and run Ollama?

Please note that the execution of LLMs can be compute intensive.
A minimum of 16GB system OR GPU RAM is required.

  (•) Local     Ollama 0.40.7, answering on 127.0.0.1:11434

  ( ) Remote — available in a later version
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
| below 0.35.0 | `Ollama 0.30.8 is too old — 0.35.0 or newer is needed` | `Download Ollama`, `Check again` |
| remote (phase 7) | unreachable / answering, as specified in Part 6 | — until phase 7 |

**Remote is a disabled radio until phase 7.** The phase that builds this page cannot build the remote path, so
the option is present, greyed, and reads `available in a later version`: visible intent, no control that does
nothing. The remote branch stays specified here and in Part 6, and is built in phase 7.

**Ollama version floor: 0.35.0, enforced and nameable.** Every measurement in this repository was taken against
0.40.7. The floor is set by the route the models install through, not by the models:

| capability we rely on | first version | source |
| --- | --- | --- |
| `hf.co/<repo>:<quant>` pulls — how `index-translate` installs | 0.3.0 | Hugging Face "Use Ollama with any GGUF" docs |
| `think: false` on `/api/generate` — our only reasoning suppressor | 0.9.0 | Ollama v0.9.0 / Thinking docs |
| HF pulls unbroken — 0.34.2 answers "blocked redirect to a different host" | 0.34.3 | Ollama v0.34.3 notes: "Fix for model pulls from HuggingFace" |
| **CVE-2026-103663** — unauthenticated `POST /api/pull` with a traversal sequence as a layer digest writes outside the model store; critical 9.4 where that path is executable (Ollama Docker images), 6.9 otherwise | **0.35.0** | CVE record `>=0.14.3, <0.35.0`; fix verified in source: `v0.35.0` adds `validateBlobs()` → `manifest.ValidateDigest()` in `transfer.go` |
| `translategemma` (Gemma 3 base) | 0.6.0 | Gemma 3 on the Ollama library |
| `index-translate` (Qwen 3.5 base) | 0.17.5 | Qwen 3.5 on the Ollama library |

So the floor is **0.35.0**, and it moved twice while being researched: 0.34.3 was chosen for the pull fix, then
raised one patch line for a critical path-traversal CVE that 0.34.3 and 0.34.4 both carry. Both reasons are
concrete — below 0.34.3 the install fails, and below 0.35.0 the daemon is exploitable by anyone who can reach its
port. The page names it — "Ollama 0.30.8 is too old; LocalizePipe
needs 0.35.0 or newer: older versions cannot install the Hugging Face models, and carry a critical download vulnerability." — with `Download Ollama` and
`Check again` beside it.

Enforced, unlike the hardware chips: a program's version is a fact, not a measurement of a machine, and there is
no case where an older daemon works.

**It is a floor, and it lives in one constant.** The operator intends to raise it as the ecosystem moves, so it
must be a single editable value with its own justification, not a string scattered through messages:

```kotlin
internal object OllamaVersionRequirement {
    /**
     * Floor, not a target. Two reasons, both concrete:
     *  - below 0.34.3, `hf.co/` pulls answer "blocked redirect to a different host", so
     *    index-translate cannot be installed at all;
     *  - below 0.35.0 the daemon carries CVE-2026-103663 (critical 9.4 in the Docker layout,
     *    6.9 otherwise): an unauthenticated POST /api/pull with a traversal sequence as a layer
     *    digest writes outside the model store.
     * Set 2026-11-20; re-check when the value is more than a few months old.
     */
    const val MINIMUM = "0.35.0"
    const val RELEASED = "2026-09-28"
    const val DOWNLOAD_URL = "https://ollama.com/download"

    fun isSupported(reported: String): Boolean = compare(reported, MINIMUM) >= 0

    /** Segment-wise numeric compare: "0.4.10" is older than "0.40.7", which a string compare gets wrong. */
    private fun compare(a: String, b: String): Int { /* ... */ }
}
```

- Every message reads "needs 0.35.0 **or newer**" and links `DOWNLOAD_URL`. The floor is a minimum; a newer
  daemon is the expected case, since Ollama ships several releases a month.
- `OllamaVersionRequirementTest` covers the compare: `0.35.0` passes, `0.34.9` fails, `0.4.10` fails against
  `0.40.7`, and a version with a suffix (`0.40.7-rc1`) is handled rather than crashing.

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

**3 · How should LocalizePipe choose models** — the first page that evaluates a requirement, because it is
the page that creates one. The heading is the operator's own first line; an earlier draft called it
"Operating mode", which was one letter away from page 2's "Operation Mode" and pointed at the wrong page.

### Local: requirements on the options, never a lock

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

### Local where a mode does not fit — warning, not a lock

The box is a **pure function of (selection, memory result, disk result)**. Two kinds of box, three axis
variants each, so six texts — all generated from one template, never hand-written per case:

```
  exheadline   operator:  "Your machine sadly does not satisfy the LLM requirements."
               mode-named: "This machine does not meet the requirements for <mode>. It will likely not work."
  axline       "<mode> needs <needRam>GB RAM (<haveRam>GB here) and <needDisk>GB free disk (<haveDisk>GB free)."
  remedy       memory: "Please navigate back and choose a remote Ollama host which has enough resources."
               disk:   "Free some space here and this clears itself; or navigate back and choose a remote
                        Ollama host with enough storage."
               both:   the memory sentence, then the disk sentence.
  caveat       "Hardware detection can also be wrong on unusual setups — if translations do work for
               you, ignore this."
```

`axline` quotes **the selected mode's** bars, and quotes only the axes that failed. That is the whole
parameterisation, and it removes the trap that made an earlier draft print "Extended Hybrid needs 55GB" to
someone who had selected a 15 GB mode.

Which box, given what failed:

| selected mode | Small Hybrid | box |
| --- | --- | --- |
| Small Hybrid | fits | none |
| Single model (Small's bars) | fits | none |
| Small Hybrid or Single model | short | operator — "no mode fits", since Small is the floor |
| Extended Hybrid | fits | none when Extended fits; **mode-named** when it does not |
| Extended Hybrid | short | operator — Small is short, so Extended is too |

Reachable machine classes, which is what the tests enumerate:

| memory | disk | Small Hybrid selected | Extended Hybrid selected |
| --- | --- | --- | --- |
| both met | both met | no box | no box |
| short | met | operator, memory | mode-named, memory |
| met | short | operator, disk | mode-named, disk |
| short | short | operator, both | mode-named, both |

Seven distinct machines collapse into these four rows; the mode-named memory variant is reachable **only**
with Extended selected, which is why every mode-named sketch in this document shows Extended.

**Mode-named, memory short, Extended selected** — the shape a render test asserts:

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

  +--------------------------------------------------------------+
  | ! This machine does not meet the requirements for Extended   |
  |   Hybrid. It will likely not work.                           |
  |   Extended Hybrid needs 30GB RAM; this machine has 16GB.     |
  |   Please navigate back and choose a remote Ollama host which |
  |   has enough resources.                                      |
  |   Hardware detection can also be wrong on unusual setups —   |
  |   if translations do work for you, ignore this.              |
  +--------------------------------------------------------------+

                                     [ Back ]  [ Continue ]
```

**Operator, disk only, Small Hybrid selected** — the variant that self-heals, and the one where naming the
wrong mode would do real damage:

```
  (•) Small Hybrid (sweet spot, 16GB RAM, recommended)
      - 14GB RAM ✅ - 15GB disk ❌
  ( ) Extended Hybrid (32GB+ RAM required)
      - 30GB RAM ❌ - 55GB disk ❌

  +--------------------------------------------------------------+
  | ! Your machine sadly does not satisfy the LLM requirements.  |
  |   Small Hybrid needs 14GB RAM (16GB here) and 15GB free disk |
  |   (10GB free).                                               |
  |   Free some space here and this clears itself; or navigate   |
  |   back and choose a remote Ollama host with enough storage.  |
  |   Hardware detection can also be wrong on unusual setups —   |
  |   if translations do work for you, ignore this.              |
  +--------------------------------------------------------------+

                                     [ Back ]  [ Continue ]
```

- **The user can proceed.** Chips and box are advice. `Continue` stays enabled and the chosen mode is the
  one recorded. A machine that fails the probe may still run the models; refusing would take that away on
  the strength of a number we cannot always compute correctly.
- **The default does not move.** Small Hybrid stays selected even when failing: it is the cheapest option and
  the least likely to strain the machine, and switching the preset for the user would be the silent
  downgrade D3 forbids.
- **The box is on screen before the user touches anything**, because Small Hybrid is preselected and this
  page opens in warning state on a short machine. The warning describes the machine, not the click.
- **The operator's headline is reused verbatim.** Only `axline` and `remedy` are generated, and the disk
  remedy sentence is the one line in this design I wrote rather than the operator.
- **The caveat is in every variant**, disk-only included: a machine with space on another partition, or a
  container, can still work.

**Axis changes must not be visible as a disappearance.** The box is recomputed on every probe and on every
selection change; a variant may appear, disappear, *or swap text while staying on screen*. The case that
matters: Extended selected, 16 GB RAM and 20 GB free gaps both axes; the user frees 40 GB; the box must
remain, now reporting memory only. Treating "all chips green" as the only reason to clear the box would show
the `both` numbers on a machine whose disk is now fine.

**Probe failure changes nothing.** If a probe times out (2 s budget, shared filesystem), the last good values
stand: no new marks, no box recomputation, no flicker. A stale verdict labelled as current is a smaller lie
than a box that blinks because a build wrote a file.

**No hysteresis, deliberately**, but the comparison is against the bar rounded down to whole GB, so a machine
hovering at 15.1 / 14.8 / 15.2 GB flips at the 15 GB boundary rather than on every poll. If that proves noisy
in practice, the fix is two consecutive agreeing probes, not a hidden margin.

**A stored single-model choice is shown as chosen, not converted.** A user who set Single model in Advanced
▸ Routing re-opens the wizard and sees three options, with their own chosen:

```
  ( ) Small Hybrid (sweet spot, 16GB RAM, recommended)
      - 14GB RAM ✅ - 15GB disk ✅
  ( ) Extended Hybrid (32GB+ RAM required)
      - 30GB RAM ✅ - 55GB disk ✅
  (•) Single model — chosen in Advanced ▸ Routing
      Uses one model for everything.                     - 14GB RAM ✅ - 15GB disk ✅
```

- It carries **Small Hybrid's bars**, because one model is the cheapest configuration there is.
- The stored mode is left alone unless the user picks a hybrid: leaving the page with this option selected
  commits nothing. Silently rewriting a deliberate Advanced setting would be the one place the wizard
  overwrites a choice the user made on purpose.
- Choosing a hybrid here does replace it, and Settings ▸ Advanced reflects the change.
- Without this third option the page would open with no radio selected and nothing to evaluate.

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
worse than no mark. The chips are advice, not a permission, and capacity on a remote host is its operator's business.

### The chips re-evaluate every 2 seconds — only when Local is in force

Cheap, drifting facts: one `FileStore.usableSpace`, one total-memory read, and — because page 2's copy
reads system memory only. Page 2's sentence says "16GB system OR GPU RAM" as operator copy; we do not
probe VRAM, because per-vendor GPU memory detection is fragile enough to produce confident wrong answers,
and a wrong red mark is worse than a missing green one. The page-3 warning says so in one line. Polling runs while the page is
open, with no `Recheck` button, so a user who frees disk space watches `❌` become `✅` and the warning box
clear, with the selection unchanged.

- One timer per page, **stopped when the page is left or the wizard closes**.
- **In-flight guard** and a 2 s timeout per probe, so a slow filesystem cannot stack requests.
- **Only changed chips repaint**; text never re-wraps between states, so there is no flicker or jump.
- **No timestamps or counters** on screen; the page changes only when a fact changes.
- **Marks are icons only** (✅ / ❌), as the operator specified; the numbers live in the chip labels and the
  detail lives in tooltips, so nothing on the page needs to be read twice.
- If a transition changes the chips, the warning box appears or disappears **in the same pass** — one repaint, no flicker between the mark and the sentence that explains it.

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
- Per-row progress **and** throughput. The bar uses `fraction`; `12.4 MB/s` uses `bytesPerSecond`, and the status
  word stays as the second line because "pulling manifest" and "verifying sha256 digest" carry no percentage and a
  bar alone looks stuck. When bytes are unavailable the bar falls back to indeterminate rather than showing 0%.
- Cancel stops after the current request. Completed layers stay on disk, so resuming later continues rather
  than restarting.
- `Back` is disabled while downloading; `Cancel download` is the way out.
- A finished row flips to `installed` in place and the label never reflows.

A failed pull is a state, not an exception:

```
  index-translate:9b       6.4 GB    installed
  translategemma:12b       8.1 GB    failed — pull model manifest: file does not exist

  - 15GB disk ✅

  [ Try again ]                              [ Back ]  [ Continue ]
```

- The daemon's own message is shown, trimmed, after `failed —`. It is the only text on the page that
  says what went wrong, and it is the difference between a user who retries and one who files a bug.
- `Try again` retries the failed rows only; rows already installed are left alone.
- On the remote host the same state applies to a lost connection: the row reads `failed — connection
  refused`, and `Back` returns to page 2 with the address prefilled, so a wrong host is not a dead end.

Disk short:

```
  index-translate:9b       6.4 GB    not installed
  translategemma:12b       8.1 GB    not installed

  - 15GB disk ❌

  [ Download missing ]                       [ Back ]  [ Continue ]
```

`Download missing` stays enabled: the chip is advice, not a lock, so the attempt is allowed and a too-small
disk surfaces as the failed row above with the daemon's own message. `Continue` still waits for `installed`,
because that is a fact about the machine rather than a prediction about it.

### Remote

```
Models
Small Hybrid needs two models, 14.5 GB in total. They download to that host.

  index-translate:9b       6.4 GB    installed
  translategemma:12b       8.1 GB    not installed

  [ Download missing ]                       [ Back ]  [ Continue ]
```

- **No disk chip.** The remote host's storage is not ours to read, and printing this machine's free disk next
  to a download that happens elsewhere would be a lie.
- The pull targets the configured base URL, so `Download missing` fills the remote host.
- Row state comes from that host's `/api/tags`, which is authoritative for what is really there.

**5 · Verify** — proves the pipeline with the real code.

**It runs on entering the page, once, automatically** — a user should not have to ask for a proof. Before it
finishes:

```
  "Settings"  →  [ German        v ]

  translating…

                                                        [ Cancel ]
```

After it succeeds:

```
  "Settings"  →  [ German        v ]

  Einstellungen                     1.2 s · index-translate:9b

  [ Translate again ]                     [ Back ]  [ Continue ]
```

- **`Continue` is disabled until one translation succeeds.** This page is the only place
  `onboardingVerifyPassedAt` can be set, and `DONE` depends on it.
- **The target language defaults to the IDE's UI language** when the catalog supports it, otherwise `de`;
  the combo lists every language the catalog can map.
- The combo is locked while a translation runs, so the shown result always belongs to the shown language.
- **This page proves the pipeline, not the heavy models.** The sample language routes to 9B/12B, so a machine
  can pass Verify and still fail on the 35B at run time — measured reality here, where a 35B load returns
  HTTP 500 unless it spills to CPU. That failure reaches the rows with the same "try CPU only in Advanced"
  text; the page promises nothing more.

Failure text names the layer, never "translation failed":

| cause | message |
| --- | --- |
| daemon gone | "Ollama stopped answering. Start it and try again." |
| model disappeared between pages | the missing model's name and which page installs it — drift, since page 4 will not let the user arrive without it |
| model could not load | the daemon's allocation message, trimmed, plus "try CPU only in Advanced" |
| output rejected by validation | the validator's reason and the raw output side by side |

**6 · Languages** — the source language, then the targets. No scores, no tiers.

```
Languages
Which language is your text written in?

  Source language   [ English (recommended)  v ]

  LocalizePipe is tuned for English source text. Other sources might
  work, but the output may vary in quality.

  Target languages
  Detected in this project:  values-de, values-fr

  [x] de   German
  [x] fr   French

  [ + Add language… ]
```

- **The source language is the question this page exists to ask.** The project may have none set, and
  every translation depends on it, so it is first and it defaults to `English`.
- The optimisation note is operator copy and stays visible, not a tooltip: a user translating from
  German deserves to know before the first run, not after a bad result.
- **Measured tiers and per-model scores do not appear here.** They are internal data, they were shown as
  numbers no user can interpret, and the product's job is to make the choice for them. They remain in the
  evidence dialog for the curious, per language, after the fact.
- Target languages: detected folders pre-checked, unchecked ones kept, `Add language…` searches all 231.
- `Continue` needs at least one target; the source is required unconditionally.

No folders detected, the empty-project case:

```
  No language folders found in this project.

  Pick the ones you need; LocalizePipe creates values-<lang> when it
  writes.
```

**7 · Files LocalizePipe keeps** — what is written next to the translations, and why it is worth committing.

```
Files LocalizePipe keeps

Two small JSON files sit next to your translations. Both are meant to
be committed with the code.

  localizepipe-settings.json        per language: settings and your own
                                    steering text
  localizepipe-source-hashes.json   a fingerprint of each source string

Committing them is the point:

  * Your steering is reviewed like code, in the same pull request.
  * A changed source string is detected, so its translations are marked
    out of date instead of staying silently wrong.
  * A teammate clones the repo and gets identical behaviour. No hidden
    IDE state, nothing to export.
```

```
yourapp/src/main/res/values/
  strings.xml
  localizepipe-settings.json          <- committed
  localizepipe-source-hashes.json     <- committed
```

Example of the settings file, per language:

```json
{
  "description_of_file": "LocalizePipe per-language translation settings.",
  "languages": {
    "de": {
      "instructions": "Use the formal address. Product names stay in English.",
      "instructionsProvenance": "user"
    },
    "fr": { "disabled": true }
  }
}
```

- `instructions` is where a language's steering lives; `user` provenance marks it as edited by a person, so a later catalog update does not overwrite it.
- `disabled` keeps the language in the project without translating it yet.
- The hash file never needs editing: it records what the source said when the translation was made, which is the only way to tell "stale" from "wrong".
- Why it matters beyond tidiness: without the hash file the plugin can only offer "translate everything again", so a one-word source change costs a full re-run.

**8 · Adding Context** — per string only. Language-level steering is a custom feature and is deliberately
not presented here; it stays in settings for people who go looking.

```
Adding Context

The LLM in the end only sees the source string for translations.
For short strings or unclear context it is beneficial to give the LLM
additional contextual information for translation.

  <string name="menu_file_open"
      localizePipeContext="Menu action in the File menu; opens the selected file">Open</string>

  <string name="ticket_state_open"
      localizePipeContext="Status label on a support ticket; the ticket is not resolved yet">Open</string>
```

Operator copy for the lead, verbatim. Both strings are `Open` in English, and German needs two different
words for them: `Öffnen` for the action, `Offen` for the state. Same spelling, different word class — the
model cannot see that from the string alone, and gets one of them wrong about half the time.

Too vague to help, and shown as the counter-example:

```xml
<string name="menu_file_open" localizePipeContext="menu">Open</string>
```

Two facts, both short:

- **The attribute is part of the fingerprint.** Changing it marks that string's translations out of date,
  which is correct: they were made without it.
- **Placeholders stay intact** (`%1$s`, `{count}`). Context describes meaning, never rewrites them.

The page ends there. It does not mention `localizepipe-settings.json`, per-language instructions, or the
hash file — page 8 already covered the files, and steering is a feature a user should discover in
settings, not be taught in a wizard.

**9 · Done** — commits `onboardingCompletedAt`.

```
  Ready. Small hybrid, 2 models, 2 languages.

  [ Open LocalizePipe ]
```


### 2.5 Cross-cutting rules

- **Cancel / Esc** stops in-flight work, commits nothing further, keeps what was already committed, and
  preserves `onboardingStage`, so reopening resumes.
- **Back** is allowed except from `DONE`, and except while a download is running; it never re-runs
  committed effects, only probes.
- **One operation at a time.** While busy the primary becomes the cancel affordance — `Cancel download`
  on page 4 — and the progress lives on the row, not in the button label. `Back` is disabled while an
  operation runs; `Cancel download` is the way out.
- **No dead ends.** Every *blocked* state — page 2 daemon, page 4 models, page 5 verify, page 6 targets —
  has exactly one primary action and a route to Settings. Page 3 is not a blocked state at any point.
- **Failure names the layer**: daemon, model, disk, memory, string. Never a bare "failed".
- **Accessibility**: labels attached to controls, focus starts on the primary button, no status conveyed by
  colour alone (every coloured state also has words), mnemonics on the buttons.

### 2.6 Test matrix

| level | what |
| --- | --- |
| pure logic | `OnboardingStateTest`: resume from each stage, committed steps skipped, `nextIncomplete()` terminating at `DONE` after `CONTEXT`, `onboardingAutoOpenedAt` suppressing a second automatic open, and the axis results (`Met` / `Short(have, need)`, memory and disk independently) and the chip tooltips — `needs 30GB, this machine has 16GB`, `needs 55GB, this machine has 20GB`; which box shows is `Advice`, never the page. |
| parsing | `HardwareProbeTest` against captured `/api/version` and `/api/tags` payloads, plus unreachable and malformed cases. |
| downloader | `ModelDownloaderTest` with a fake progress source: sequential order, total accounting, cancel mid-model. |
| render | `OnboardingRenderTest` via the platform harness, twenty-three scenes, each looked at through `.pi/ui`: the nine happy pages, page 3 in all six box states (operator and mode-named x memory / disk / both), page 3 remote, page 4 downloading, page 4 disk-short, page 4 failed-pull, page 4 remote, page 2 daemon-down, page 5 verify-fail, page 6 no-folders. |
| timer | `OnboardingPollingTest`: the probe timer starts on entering the page and stops on leaving, a second probe is skipped while one is outstanding, and a changed chip does not relayout its neighbours. None of that is observable in a snapshot. |
| advisory | `ModeAdviceTest`: a table over the four machine rows x two selections asserting `Advice` (none / operator / mode-named) and its axis set; `Continue` enabled while a chip shows ❌; the selection never changes when a ❌ appears or clears; a variant swapping text without disappearing when one axis recovers; no box under Remote; `Advice` never returns operator while Small Hybrid fits; a single-model selection evaluates with Small's bars and commits nothing on leaving. |
| run | `UnmetRequirementRunTest`: an unmet requirement attempts the run, the GPU retry is tried first, and a genuine failure lands as `ERROR` rows plus `Open setup` rather than a pre-emptive refusal. |
| pull | `ModelInstallReferenceTest` plus a page-4 assertion that the download requests `family.installReference`, never `ollamaTag`. |
| manual | one end-to-end run on this machine, evidence in `build/tmp/onboarding-e2e.txt` (same pattern as `build/tmp/model-reinstall-e2e.txt`). |

### 2.7 Assumptions to correct if wrong

1. Closing mid-download **cancels** it; no background downloading after the wizard closes.
2. After `DONE`, the toolbar action opens Settings, not the wizard.
3. Page 4 has no skip, but no lock either: `Download missing` can be pressed on a short disk and fails
   visibly. `Continue` waits for `installed`.
4. The Languages page applies only to the project that triggered the wizard.

## Part 3 — Settings, redesigned

### Two pages, because there are two scopes

`routingMode`, models and the connection are properties of the installation. Source language, target languages
and scan scope are properties of the project. Splitting them is what makes "nothing is locked behind the wizard"
(D6) true, and it is what stopped the previous draft from deleting the source-language control entirely.

```
Settings ▸ Tools ▸ LocalizePipe            plugin-wide

  This machine       … verdict line, see below
  Models             … selector + groups, see "The Models section"
  Test               "Settings" → German      [ Translate ]   Einstellungen · 1.2 s
  ▸ Advanced         Connection · Generation · Quality · Routing

Settings ▸ Tools ▸ LocalizePipe (Project)  current project

  Source language    [ English (recommended) v ]
                     LocalizePipe is tuned for English source text. Other sources might work, but the
                     output may vary in quality.
  Languages          de  German    steering: default    [ Details ]
                     fr  French    steering: yours      [ Details ]
                                                       [ Add language ]
  Scanning           scan scope · source-change markers
```

- **The Languages list moved here** because it lists the project's folders, not the installation's models. Page 6
  writes the same keys.
- **`steering: default` / `steering: yours`** replaces `supplied`, which did not say by whom. `yours` is the
  `user` provenance from `localizepipe-settings.json`, and it is what survives a catalog update.
- **No tiers, no scores.** Same reason as page 6: they are internal data and they invite a decision the router
  already makes. `Details` opens the evidence dialog for anyone who asks.
- **The base URL stays editable.** It is live today, it is what Part 6's remote mode will use, and hiding it until
  phase 7 would make the field a lie in the other direction. Only page 2 hides the remote *radio* until then.

### The Models section

```
  This machine       31 GB memory · 124 GB free
                     plus, only when the selected mode's bars are not met, one line:
                     "Extended Hybrid needs 30GB RAM; this machine has 16GB."
                     "Extended Hybrid needs 55GB free disk; 20GB are free."
                     "Extended Hybrid needs 30GB RAM (this machine has 16GB) and 55GB free disk
                      (20GB are free)."
                     No marks here, no remedy, no caveat — those belong to the wizard, which is where a
                     user can act on them. A machine that meets the bars gets no verdict line at all.

  Models
    How models are chosen
      (•) Small hybrid    [recommended]  9B + 12B, the better one per language     14.5 GB
      ( ) Extended hybrid                27B + 35B added for the languages        54.2 GB
                                         where they win

    ── Required by Small hybrid ───────────────────────────────────────────────────────
      index-translate:9b        6.4 GB   installed · tuned here            [Remove]
      translategemma:12b        8.1 GB   installed                          [Remove]
      14.5 GB of 15 GB · 124 GB free

    ── Only used by Extended hybrid ───────────────────────────────────────────────────
      translategemma:27b       17.4 GB   not installed                  [Download]
      index-translate:35b      22.3 GB   not installed                  [Download]

    ▸ Other models in Ollama (n)     LocalizePipe does not use them
```

**The selector offers the two hybrids only.** Single model is a mode, but a peer radio here would contradict the
decision that it lives in Advanced as an escape hatch, and would make three choices compete with the one we
recommend. It is:

```
  ▸ Advanced
      Routing      ( ) Use the hybrid choice above
                   (•) Single model   [ index-translate:9b  v ]   one model for everything
      Connection   Ollama base URL  http://127.0.0.1:11434
                   Runtime         [ Auto (Ollama decides) | CPU only | GPU preferred ]
      Generation   Temperature 0.1 (fixed, for reproducibility) · Timeout 45 s · Retries 1
                   [ ] Remove trailing period
      Quality      [ ] Allow translating languages measured below the quality bar
```

When Advanced ▸ Routing is set to Single model, the Models section keeps its shape but its required group lists
that one model and its header reads `Required by Single model`:

```
    ── Required by Single model ───────────────────────────────────────────────────────
      index-translate:9b        6.4 GB   installed · tuned here            [Remove]
      6.4 GB of 7 GB · 124 GB free
```

**States live inside their group**, and the group header owns the aggregate:

```
    ── Required by Small hybrid ───────────────────────────────────────────────────────
      index-translate:9b        6.4 GB   installed · tuned here            [Remove]
        hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M
      translategemma:12b        8.1 GB   ██████████░░░░  62%  12.4 MB/s
      8.9 of 14.5 GB                                          [Cancel]
```

```
    ── Only used by Extended hybrid ───────────────────────────────────────────────────
      translategemma:27b       17.4 GB   failed — pull model manifest: file does not exist
                                                  [Try again]      [Download both]
      index-translate:35b      22.3 GB   not installed
```

**A required row that is missing** — the state a user reaches after `Remove`, and the one the previous draft
never drew:

```
    ── Required by Small hybrid ───────────────────────────────────────────────────────
      index-translate:9b        6.4 GB   not installed                  [Download]
      translategemma:12b        8.1 GB   installed                          [Remove]
      6.4 of 14.5 GB                                          [Download missing]
```

### Rules the section obeys

1. **The reference line appears only when it differs from the friendly tag.** Pulling always uses
   `family.installReference`; the friendly name is what is printed everywhere else, and the HF spelling is what
   `ollama list` shows.
2. **No ✅/❌ marks.** A row's word carries state (`installed`, `not installed`, `waiting`, `failed`, `62%`), and
   the verdict line above already names the failing axis. Two vocabularies for one fact is how the wizard's early
   drafts went wrong.
3. **`tuned here` is a truncated label with a tooltip** — `num_gpu 999 · num_ctx 2048 · num_thread 8`.
4. **`Remove` deletes every installed spelling of that family** and names them in the confirmation — `index-translate:9b`, `index-translate:9b-opt`, `hf.co/…`. Deleting one of three would leave 12.8 GB on disk and a
   row that still reads `installed`. It is disabled while a run is active.
5. **A removed required model changes nothing else.** The mode stays, `onboardingCompletedAt` and
   `onboardingVerifyPassedAt` are not cleared, and the tool window reports the missing model as an `ERROR` row with
   `Open setup`. Reverting onboarding state on a disk action would re-open a wizard the user already finished.
6. **Group totals are printed against their bar**, not against free space alone: `14.5 GB of 15 GB`,
   `54.2 GB of 55 GB`. That is the same figure the wizard's chip uses, which is the only way the two surfaces
   cannot disagree.
7. **One primary per group.** `[Download missing]` when a required row is missing, `[Download both]` in the
   optional group once Extended is chosen; otherwise the action belongs to the row.
8. **`Download` and `Download all` handle failures the same way**: `not installed` rows are fetched, `failed` rows
   are retried, in group order, sequentially, with `[Cancel]` in the group footer.
9. **Switching the mode does not download, and does not stop a download.** The radio stays enabled, an in-flight
   transfer continues, and a finished optional model stays installed — the optional group stays visible when the
   mode is Small, it simply is not required.
10. **Row actions are out-of-band.** `Download`, `Cancel`, `Try again` and `Remove` are immediate and take no part
    in `isModified`/`apply`/`reset`; only the radio and the Advanced fields participate, so `Cancel` on the dialog
    never reverts a downloaded model and `OK` never interrupts one.
11. **A deprecated family is never downloaded.** If it is installed it reads `installed · deprecated` and counts
    under `Other models`; a mode can never select it, since modes are built from `evaluated && !deprecated`.
12. **`Other models in Ollama (n)` classifies by `familyForTag`** — the same prefix-lenient resolver routing uses,
    so `-opt` and `hf.co/` spellings count as related. The count is of **distinct digests**, so three spellings of
    one model count once.
13. **The section has no default.** Settings shows the current value; only the wizard has a default, and only page 3
    refuses to move it.
14. **The radio writes `routingMode ∈ {SMALL_HYBRID, EXTENDED_HYBRID}` on `Apply`.** Advanced ▸ Routing writes
    `SPECIFIC` plus `specificFamilyId`. The wizard's MODE page is the only other writer and **never** writes
    `SPECIFIC`, so a stored single-model choice survives a wizard run untouched.
15. **A mode change does not invalidate verification.** `onboardingVerifyPassedAt` records that the pipeline works,
    not that a particular model ran — page 5 says so — so switching to Extended does not send the user back
    through the wizard.
16. **Removing the family the Advanced picker points at** leaves the picker showing it as `not installed`, and the
    tool window reports an `ERROR` row. The picker does not fall back to another family, because that would change
    what a single-model user translates with, invisibly.

### What moves, and why

| today | after | why |
| --- | --- | --- |
| Provider combo | **deleted** | One provider (D1). |
| HF base URL / model / token | **deleted** | D1; also removes a secret-bearing field entirely. |
| Routing mode combo with enum names | two labelled choices inside Models, with consequences and a size; Single moved to Advanced ▸ Routing | D2/D5, and single model stays an escape hatch rather than a peer. |
| "Translation quality" as its own section | **folded into Models** | It held a radio and no state; the state now sits directly beneath the choice. |
| Ollama model combo + availability label + pull button | grouped inventory: required / optional / unused, one action per row | The combo asked the user to pick one model when the product's value is picking per language. |
| Runtime mode | Advanced ▸ Connection | Correctly an override, not a decision. |
| RAM guidance paragraph (6 lines) | the verdict line, plus the wizard's warning when short | Guidance belongs next to the choice it justifies. |
| Test panel | plugin-wide Test section, unchanged behaviour | The best support tool we have; keep it, not as the third thing on the page. |
| Allow-below-bar checkbox | Advanced ▸ Quality | An override with a quality warning; it should not compete with the default. |
| Languages list | project page, with the source language | It is project data, and page 6 must have a settings home for D6. |

### Render scenes, and what assertions cannot cover

Part 3 adds six scenes to the settings gallery: required group installed with an HF reference line; required
group with a missing row and its `[Download missing]`; optional group mid-download with one row `waiting`; a
required row `failed` with the daemon's message; the verdict line in its disk-only variant; and
`Other models in Ollama` expanded.

Everything else is asserted, not rendered, because it is state or text and not layout:
`SettingsModelsSectionTest` (rules 1-13), `SettingsMachineLineTest` (no verdict line when the bars are met, per
mode), and one case that changing the radio starts no download and stops none.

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

## Part 8 — Rendering the pages, and looking at them

The plan is not "done" when a phase compiles. Every new screen has to be rendered, looked at, and only then
asserted. That is now cheap, and the previous rounds proved assertions cannot see the defects that matter: a
toolbar that measures to zero until `updateActionsImmediately()`, a tree collapsed to one row by a
`JSplitPane` divider default, combo boxes showing `SMALL_HYBRID` instead of a label, an unmasked token field.
None of those fails a test; all of them are obvious in a PNG.

**How to render.** `BasePlatformTestCase` works, because `testFramework(TestFrameworkType.Platform)` is
already in `build.gradle.kts`. Darcula is not in `getInstalledLookAndFeels()` in this build, so install it by
class name:

```kotlin
val darcula = Class.forName("com.intellij.ide.ui.laf.darcula.DarculaLookAndFeelInfo")
    .getDeclaredConstructor().newInstance() as LookAndFeelInfo
UIManager.setLookAndFeel(darcula.className)
```

Three rules learned the hard way, all of them silent failures:

- **Render the step's panel, not the `DialogWrapper`.** A dialog needs a peer; a `JPanel` at the page size
  (860×660) paints fine into a `BufferedImage`.
- **Lay out recursively.** `validate()` is a no-op without a native peer, so a render without explicit
  `doLayout()` produces overlapping components at (0,0).
- **A small PNG proves nothing.** File size is not ink; measure painted pixels with `.pi/ui/inspect.js`.

**Every page, every state.** Each state in the render matrix (Part 2.6) gets a scene, is rendered to
`build/tmp/onboarding/<scene>.png`, and is inspected. A contact sheet is generated for overview, but the
decision is made on the individual PNG, zoomed.

**The checklist applied to every render**, in this order:

1. **Text is present and complete** — no clipped labels, no ellipsis the design did not ask for, no empty
   regions where copy should be.
2. **The copy matches the plan's copy** — opened side by side, not from memory. A missing paragraph is the
   defect that has actually happened here.
3. **State is visible** — on wizard pages the chips carry ✅/❌ and the box is the right variant; in settings a
   row's word carries state and there are no marks. Either way: the primary button has the right label, and the
   right button is enabled.
4. **No raw identifiers** — no enum names, no tag strings where a friendly name belongs, no `null`.
5. **Layout holds** — nothing overlaps, nothing is cut at the bottom, no horizontal scrollbar, focus is on
   the primary action.
6. **Accessibility** — labels bound to controls, tooltips present on the chips and on the box.

**The gate.** A phase is complete when its scenes exist, have been looked at, and the observations are
written down (what was seen, what was changed). "The test passes" is not the gate; the test comes after the
look, and it encodes what the look established.

### Part 8 addendum — the seam signatures

Written once, here, so the three prose descriptions (§2.6, Phase 2, page 3) cannot drift from each other.
`Advice` is the only thing that decides which box shows; the old `BoxFor` name is retired.

```kotlin
package de.aarondietz.localizepipe.onboarding

enum class Axis { MEMORY, DISK }

sealed interface AxisResult {
    data object Met : AxisResult
    data class Short(val haveGb: Double, val needGb: Double) : AxisResult
}

data class HardwareReport(val memory: AxisResult, val disk: AxisResult) {
    val axes: Set<Axis> =
        buildSet {
            if (memory is AxisResult.Short) add(Axis.MEMORY)
            if (disk is AxisResult.Short) add(Axis.DISK)
        }
}

sealed interface Advice {
    data object None : Advice
    data class Operator(val modeId: String, val axes: Set<Axis>) : Advice
    data class ModeNamed(val modeId: String, val axes: Set<Axis>) : Advice
}

enum class SetupTarget { LOCAL, REMOTE }

interface HardwareProbe {
    fun totalMemoryGb(): Double
    fun freeDiskGb(resourceRootPath: String?): Double
    fun daemonVersion(baseUrl: String): String?   // null when unreachable
    fun installedTags(baseUrl: String): Set<String>
}

data class DownloadProgress(
    val familyId: String,
    val fraction: Double?,      // derived, kept for the bar
    val status: String,         // "pulling manifest", "verifying sha256 digest", ...
    val completedBytes: Long?,  // /api/pull already reports these two and the parser discards them
    val totalBytes: Long?,
    val bytesPerSecond: Double?, // smoothed deltas of completedBytes over ~2s, computed here not in the UI
)

sealed interface DownloadResult {
    data object Downloaded : DownloadResult
    data class Failed(val message: String) : DownloadResult
    data object Cancelled : DownloadResult
}

interface ModelDownloader {
    fun download(familyId: String, onProgress: (DownloadProgress) -> Boolean): DownloadResult
}

interface WizardContext {
    val probe: HardwareProbe
    val downloader: ModelDownloader
    val settings: TranslationSettingsService
    val projectSettings: ProjectScanSettingsService
    val target: SetupTarget
    val mode: RoutingMode
    fun copy(page: Page, key: String): String
}

enum class Page { WELCOME, TARGET, MODE, MODELS, VERIFY, LANGUAGES, FILES, CONTEXT, DONE }
```

Two invariants the compiler can hold: `Advice.Operator` must be unreachable while `SmallHybrid` fits, and that
is asserted in `ModeAdviceTest` rather than commented; `HardwareProbe` is the only source of machine numbers, so
no page reads `Runtime` or `FileStore` directly.

### Part 8 addendum — the gaps that stop this being implementable today

These are not design decisions; they are seams the pages already assume. They belong in phase 0, before any
page is built, because every page needs them and retrofitting them is what makes a wizard untestable:

| seam | what it must be | why a page needs it |
| --- | --- | --- |
| `WizardContext` | interface exposing `hardware: HardwareProbe`, `downloader: ModelDownloader`, `settings`, `projectSettings`, `callbacks` | every step draws from it; a fake context is the only way to render a failed page without a failing machine |
| `HardwareProbe` | `totalMemoryGb()`, `freeDiskGb()`, `daemonVersion(baseUrl)`, `installedTags(baseUrl)` — all blocking, all called off the EDT | page 2 and 3 poll it; a fake probe is how the six box states get rendered at all |
| `OnboardingStore` | application-level `PersistentStateComponent` holding the eight keys from §2.3 | "once per installation" has no home unless it is application-scoped; a project-scoped store would re-open per project |
| `ModelDownloader` | wraps `pullWithProgress`, sequential, cancel-safe, progress callback per model and overall. **Changes needed in existing code:** `ParsedPullProgressLine` and `OllamaPullProgressUpdate` keep `completed`/`total` (already parsed, currently discarded), and the settings pull stops setting `isIndeterminate = true` so it can show a determinate bar — the scan path already does this. | page 4 and the settings Models section; a fake downloader is how downloading and failed states get rendered |

**Copy lives in `LocalizePipeBundle`, and the bundle is the source of truth.** Operator decision: the plan's
wording is the reference during the alpha, but the moment phase 0 lands, the bundle owns it. Two gates keep the
two from drifting:

- `WizardCopyCoverageTest` fails if any `Page` key is missing from the bundle, or if a step class holds copy as
  a literal (checked by asserting every step's rendered text against the bundle values, not by scanning source).
- The render scenes are the visual half: a page whose bundle text changed but whose scene was not re-looked-at
  is the defect that has already happened twice in this document.

And: the `Finish setup` action must be registered in `plugin.xml` before page 1 is reachable from the tool
window.

## Part 5 — How this gets built, and how it gets verified

| phase | content | verification |
| --- | --- | --- |
| 0 | **Seams** (Part 8 addendum): `WizardContext`, `HardwareProbe`, `OnboardingStore`, `ModelDownloader`, bundle strings, action registration | Each seam unit-tested with a fake; no page built yet, so nothing can be hard-wired around a real probe |
| 1 | Remove HF: migration, request path, sizing, settings fields, tests | Full suite; `SettingsPanelRenderTest` no longer renders an HF page; manual migration test with a stored HF value. |
| 2 | Defaults: small hybrid is the only automatic preset; explicit `routingMode` independent of model selection; requirements surfaced as **advisory** chips and warning | `SeverityFamilyScopeTest`, `ModelRoutingTest`; a test that a fresh state yields small hybrid regardless of memory, that a short machine gets the warning sentence and can still select either mode, and that no path downgrades a stored choice silently. |
| 3 | Settings rebuild: three sections + Advanced, Models grouped and owning the selector | Render every section through `.pi/ui` and look at it; the three Models scenes above; assertions on section order, that no HF control exists, and that `Download` requests `installReference`. |
| 4 | Wizard: nine steps, state machine, daemon detection, mode selection, model download with progress | Each step rendered via the platform harness (`SettingsPanelRenderTest` pattern); a state-machine test for resume paths; a failure-path test per row of the failure table. |
| 5 | Empty states + `Finish setup` action | Rendered in the gallery in both empty-state variants, plus the toolbar action in a populated panel. |
| 6 | Language step wiring: source language, detected targets, searchable add — no tiers | Render with 0, 2 and 231 languages. |
| 7 | **Deferred:** remote Ollama — machine choice on the first screen, `Test connection`, remote pull, remote unload, requirement wording reworked, LAN warning | Deferred by operator decision. Constraints recorded in Part 6 so phases 1–6 do not preclude it; the unload path already works remotely today. |

The `.pi/ui` toolkit is the verification loop throughout, and Part 8 is its protocol: every new screen gets a
scene, the scene is rendered, and I look at it before claiming it works. That is now cheap, and the last two rounds proved it catches things
assertions cannot (raw enum names, an unmasked token, a tree collapsed to one row).

---

## Answers (2026-11-19)

1. **First run:** auto-open the wizard. No banner; the empty state carries an abandoned setup.
2. **Downloads:** one click for both models.
3. **Single model:** Advanced only — a quality choice, never a hardware fallback. No machine is given it
   automatically; they choose one of the two hybrids.
4. **Test translation:** stays in settings, unchanged.

Amended 2026-11-20: **the requirements are advice, and nothing refuses on them.** 14 GB RAM and 15 GB free
disk (30 GB / 55 GB for Extended) are the numbers, shown as chips plus one warning sentence, with the detail
in tooltips. The wizard continues, the run attempts, and a genuine resource failure surfaces as the daemon's
own message on the affected rows. The reason is the operator's: hardware detection can be wrong on unusual
setups, so a red mark must not be the thing that stops the product.

## Part 6 — Remote Ollama (deferred, still in scope)

A later stage, but the design must not paint us into a corner now.

**What already exists:** everything goes through `settings.ollamaBaseUrl()`, so pointing the plugin at
another host is a configuration change, not a rewrite. `/api/tags`, `/api/show`, `/api/ps` and the pull
endpoint all work against a remote daemon; the tuned-tag preference (num_gpu, num_ctx) is read from the
*server's* Modelfiles and stays correct.

**What the requirements become.** 14 GB RAM and 15 GB disk describe *this* machine and cannot be detected on
another one. For a remote endpoint the gate changes shape: the endpoint must answer, report a version we
support, and already hold the required models — a remote host cannot be asked whether it has 16 GB, so we
do not pretend to know. The wizard then says "using the server at 192.168.1.50; requirements are that
host's responsibility", and the Models step offers to pull *to the server*.

**Constraints to respect in the UI:**

- Plain HTTP with no authentication. A non-loopback endpoint is a LAN-only arrangement and the UI must say
  so rather than implying security we do not have.
- **No authentication exists, in any version.** CVE-2025-63389 (critical) covers Ollama's model-management
  endpoints, and it has no fix in any release up to 0.40.18 — its affected range is even contradictory across
  GHSA, the Go vulnerability database and NVD. Practical consequence for us: a version floor cannot help, and
  neither can the plugin. LAN mode is therefore a trusted-network arrangement, the UI says so, and we do not
  offer any path that would expose a daemon to the internet. Anything that can reach the port can pull models
  to it and delete them.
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

  (•) This machine                 31 GB memory · 126 GB free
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

### Phase 0 — Seams (landed 2026-11-24)

Package `onboarding/`, six files, no page built yet:

| file | contains |
| --- | --- |
| `HardwareReport.kt` | `Axis`, `AxisResult`, `HardwareReport`, `Requirements` + `HardwareRequirements` (14/15, 30/55; specific derived from the family) |
| `Advice.kt` | `Advice.None | Operator | ModeNamed` + `AdvicePolicy.decide` |
| `OnboardingProgress.kt` | `Page`, `SetupTarget`, the eight keys as one pure value, `nextIncomplete()`/`finishSetupPage()`/`shouldShow()` |
| `OnboardingStore.kt` | application-level `PersistentStateComponent`, `localizepipe-onboarding.xml`, roaming disabled |
| `HardwareProbe.kt` | interface + `SystemHardwareProbe` (advisory: an unmeasurable axis returns null) |
| `ModelDownloader.kt` | `DownloadProgress`, `DownloadResult`, `ThroughputMeter`, `OllamaModelDownloader` |

`OllamaModelAvailabilityChecker` now keeps `completed`/`total` on the parsed line and the progress
update, and gained `daemonVersion()` for the 0.35.0 gate.

Resume is driven by the last page **left**, not by a set of completed outputs: a fresh install starts
at Welcome, and `Finish setup` after a completed run starts a new run rather than reopening Done.

**Four defects the seams now avoid, found while building them** — each would have shipped as a user-visible
bug: a failed verify stamping a pass; CONTEXT completing the wizard; `Advice.Operator` on a machine where
Small Hybrid fits; and a downloader reporting `Downloaded` because the stream ended rather than because the
model is installed.

**What still needs fixing, and where it gets fixed** (from the phase-0 review; none of these is a
blocker for the seams, all of them are user-visible if they ship):

| # | defect | why it matters | fixed in |
| --- | --- | --- | --- |
| 1 | A silent daemon can hang a pull. `HttpRequest.timeout()` bounds headers only, and cancellation is observed only when a line arrives. | A stalled 22 GB transfer blocks page 4 with a cancel button that does nothing until data moves. | phase 4 (needs a read timeout or a reader thread; the page is where the deadline is explainable) |
| 2 | `Cancelled` proves our side stopped reading, not that the daemon stopped writing. | The copy must not say "download stopped"; a cancelled pull can keep writing to disk. | phase 4 |
| 3 | `OnboardingStore` flushes on the next platform save, not on write. | Killing the IDE right after `Not now` re-offers the wizard once. | phase 4 (one `saveSettings()` on the EDT after `markAutoOpened`) |
| 4 | The store keeps `routingMode` as "what the wizard proposed", while the product's mode lives in `TranslationSettingsService`. | If page 3 writes only the onboarding key, its answer lands where the translator never reads it. | phase 4, page 3 writes the service; the key stays for resume only |
| 5 | `OllamaModelAvailabilityChecker` builds an `HttpClient` per request and never closes it. | A four-model run with retries leaks selector threads. | phase 4, alongside the read-timeout change |
| 6 | A stalled window reports `0.0` bytes/s, indistinguishable from a measurement. | The bars must not print "0.0 MB/s" while the daemon is verifying a digest. | phase 3, the render decides whether to hide it or say "waiting" |
| 7 | `InstalledModels` does not dedupe by digest. | Two spellings of one model double the settings `Other models (n)` count. | phase 3 (the count is its only reader; the digest has no consumer before then) |

`candidatesFor` now ends with a tier keyed on `familyForTag`, so a reference routing would call can never
read as "not installed": `ollama cp index-translate:9b index-translate:9b-copy` used to fail that check
while `familyForTag` matched it. Covered by `InstalledModelsTest.aLocallyCopiedTagStillSatisfiesItsFamily`.

The remaining accepted limitations are listed above; the three that are genuinely product decisions
rather than defects stay as they are.

**Known limitations recorded, not fixed:**

- **A silent daemon can hang a pull.** `HttpRequest.timeout()` bounds the response headers, not the body, and
  cancellation is only observed when a line arrives. A stalled 22 GB transfer blocks page 4 indefinitely.
  Needs a socket-level read timeout or a reader thread; scheduled with phase 4, where the cancel button exists.
- **`Cancelled` is a claim about our end.** Closing the client stream does not prove the daemon stopped writing.
  The copy must not promise otherwise.
- **`totalBytes` is a layer's total, not a model's.** The downloader accumulates finished layers and divides by
  `family.storageGb`, so the bar is whole-model; the raw per-layer total is never printed as a model size.
- **The store is not flushed explicitly.** `Not now` is persisted on the next platform save, not immediately.
  Killing the IDE in that window re-offers the wizard once.

### Status — 2026-11-24 (night run)

| phase | state |
| --- | --- |
| 0 seams | landed `73c4867` |
| 1 remove Hugging Face | landed `fea1181` |
| 2 advisory requirements | landed `81af64c`, blockers fixed in `7b834af` |
| 3 settings rebuild | landed `5063bea`, render fixes `607a1dc`, blockers `02f8294` |
| 4 nine-page wizard | landed `5063bea`, render fixes `607a1dc`, blockers `02f8294` |
| 5 empty state | landed `5063bea`, blocker fixed `02f8294` |
| 6 language step | landed `1610ea7` |
| 7 remote Ollama | deferred by operator decision; constraints stay in Part 6 |

Suite: **357 tests, 0 failures, 6 skipped** (the opt-in live/preview tests). Verifier 23 pass / 4 warn / 0 fail;
generated files match `dsv-cc32c1dc9b372bf4`.

Known open items, deliberately not in scope of this plan:

- **Step G** (prompt alignment) still cannot land: no Gemini judge quota.
- **P1** (15 former-0/4 tags) needs a re-judge of 60 quarantined cells.
- The seven carry-over defects recorded in Part 7's phase-0 table, each assigned to a phase; #1, #2, #4
  and #5 were addressed where the phase landed, the rest remain listed.

### Phase 1 — Remove Hugging Face (no UI change yet)

| file | change |
| --- | --- |
| `settings/TranslationSettingsService.kt` | Delete `TranslationProviderType`. Add `providerMigratedAt` state key. On load: if the stored provider was `HUGGING_FACE`, rewrite to local and set the marker once. Delete `huggingFace*` state, `defaultOllamaModelForMachine` keeps its RAM lookup. |
| `settings/TranslateGemmaSizingGuide.kt` | `recommendedModelId(size)` loses the provider parameter; HF repo strings leave the guidance text. |
| `translation/service/LocalAiTranslationService.kt` | Delete `requestHuggingFace` and the provider branch in `translateWithRetry`; `resolveInstructions`, batch lifecycle and routing untouched. |
| `settings/LocalizePipeSettingsConfigurable.kt` | Delete the provider combo, HF panel and their `isModified`/`apply`/`reset` lines. |
| `test/.../TranslationSettingsServiceTest.kt`, `TranslateGemmaSizingGuideTest.kt`, `SettingsPanelRenderTest.kt` | Drop HF cases; the render test loses its HF page and keeps one Ollama page. |
| new `test/.../ProviderMigrationTest.kt` | A stored `HUGGING_FACE` loads as local, sets the marker once, and a second load changes nothing. |

**Landed 2026-11-24.** The legacy keys are kept as `string()` properties so they can be *erased*: dropping
the properties would have left a stored API token in `localizepipe.xml`, unread and unerasable — the real
files on this machine (`IntelliJIdea2025.3` … `2026.3`) still carry `huggingFaceApiToken`. Migration runs in
`loadState()`, marks `providerMigratedAt` once, and nulls all four legacy keys; `wasMigratedFromHuggingFace()`
drives the one-time notice in phase 3.

Collateral removals that were dead once the branch went: `executePostJson`, `HttpCallResult`, and the two
provider guards around the Ollama availability poll. `recommendedModelId(size)` lost its provider parameter.

**Deferred to phase 3:** `InstalledModels` deduping by digest. The settings `Other models (n)` count is the
only reader that needs it, and the digest is only available from `/api/tags` — carrying it through
`InstalledModels` before that surface exists would be plumbing with no consumer.

### Phase 2 — Advisory requirements and the single preset

| file | change |
| --- | --- |
| new `onboarding/HardwareRequirements.kt` (no IntelliJ imports) | Per-mode constants: Small Hybrid 14 GB memory / 15 GB disk; Extended Hybrid 30 GB / 55 GB. Values are measured (12B resident 7.82 GB, 35B 22.3 GB) rather than derived. Per-axis results (memory and disk independently, each `Met` / `Short(have, need)`), because a mode can fail both and the page draws two chips. Plus `Advice = None | Operator(mode, axes) | ModeNamed(mode, axes)`, one pure function, so the six-text rule is testable code. The page maps `Advice` to a string, the test asserts `Advice`, and nothing else decides which box shows. |
| `settings/TranslationSettingsService.kt` | `routingMode` defaults to `SMALL_HYBRID` unconditionally; the "manual model ⇒ SPECIFIC" inference goes. Single-model becomes an explicit stored choice, reachable only from Advanced. |
| `ui/toolwindow/LocalizePipeToolWindowController.kt` | **Attempt** a run whose requirements are unmet. The GPU-allocation retry (`isGpuAllocationFailure` → `CPU_ONLY`) runs first, so a spill-over success never becomes an error. If it still fails: affected rows go `ERROR` with the daemon's trimmed message, the batch aborts instead of continuing to the next model, the status line names the mode's requirement, and the panel shows `Open setup`. Only an absent model blocks outright, because that is a fact, not a prediction. Covered by `UnmetRequirementRunTest` and a gallery scene. |
| new `test/.../HardwareRequirementsTest.kt` | A 3x3 matrix of memory by disk (met, short, boundary) per mode, including **both axes short** — the state that selects the `both` copy. 13.9 / 29.9 GB and 14.9 / 54.9 GB are the boundary rows. No UI assertions here: `Continue` and the selection belong to `ModeAdviceTest`. |

**Landed 2026-11-24**, with two corrections to this table:

- `HardwareRequirements` and `Advice` were built in phase 0, so this phase only consumed them.
- The mode change needed a migration, not just a deletion. "A manual model means SPECIFIC" was
  recomputed on every read, so removing it would have silently switched every existing user who had
  picked a model to Small Hybrid — the exact silent change D8 forbids. It is now materialised once in
  `loadState()` (`migrateManuallySelectedModelToSpecific`); the stored value is authoritative after
  that. Consequence: "no model selected" blocks a batch only in SPECIFIC mode, because a hybrid
  resolves its model per language and never reads the configured one.
- The attempt/block rule is `onboarding/RunGate.kt`, tested by `RunGateTest`: an absent model blocks
  (a fact), an unmet requirement returns `Attempt(note)` and the note is used only if the run fails.
  `UnmetRequirementRunTest` is therefore split — the decision is pure and covered, the panel's
  `Open setup` affordance waits for the wizard in phase 5, because a button that opens nothing is
  worse than the status-line pointer it has now.

**Review pass over phases 1–2 (2026-11-24) — three blockers found, all fixed:**

- **A hybrid missing one family was refused outright.** `RunGate` blocked on any non-empty
  `missingFamilies`, and feasibility reports the mode's WHOLE set — so a 12B-only machine, which routes
  everything to the 12B, was told to install 9B first. This was a regression introduced by the phase
  itself: the old check ignored `missing` entirely. It now blocks only when nothing usable is
  installed (`missingFamilies.size >= consideredFamilies`, 1 for SPECIFIC).
- **SPECIFIC with no model still started, then errored every row.** `missingFamilies` is empty in that
  case, so the gate proceeded. `configuredModelMissing` now blocks with the batch path's own sentence.
- **Settings stamped `SMALL_HYBRID` over an absent mode on the first OK.** Combined with the removed
  inference, a freshly picked 27B was stored, displayed and never used. `apply()` now writes the mode
  only when it differs.

Also fixed: a corrupt/unknown stored mode name no longer drops a manual model into a hybrid (same rule
as the migration, applied on read); a manual flag with a BLANK model no longer materialises SPECIFIC (a
mode that could never translate a row); `acknowledgeProviderMigration` writes `-1` so "dismissed" stays
distinguishable from "never migrated"; the migrations now `saveSettings()` because writing state during
load is only half the job — otherwise a crash resurrects the erased token; the block message names
`installReference`, not just a display name, because `index-translate:9b` does not exist upstream; a
failed run is only blamed on hardware when EVERY row failed, and otherwise keeps its counts and stops
saying "complete"; `candidatesFor`'s new tier keys on this family's own tag shapes instead of
`familyForTag`'s bare-prefix fallback (a `translategemma:12b-27b-merge` was installable as the 12B) and
is cached, since `planExecution` asks per row; dead `LEGACY_OLLAMA_DEFAULT_MODEL`, a stale test-status
literal and `updateProviderSpecificVisibility` (now `refreshOllamaUi`) are gone.

**Deferred to phase 3:** the Settings combo still offers `Specific model only` with no family picker
beside it, so choosing it with a blank model creates a mode that cannot translate. The Advanced ▸
Routing picker from Part 3 is where that is resolved — disabling the item now would be replaced one
phase later.

### Phase 3 — Settings rebuild

| file | change |
| --- | --- |
| `settings/LocalizePipeSettingsConfigurable.kt` | Split into `ModelsSection` (selector + groups), `TestSection` and `AdvancedSection` on the plugin page, and `ProjectLanguagesSection` with the source language on the project page. There is no `TranslationQualitySection`. Every control keeps its existing persistence path; only the layout and copy change. |
| `settings/ModelStatusPresenter.kt` (new) | Turns `InstalledModels` + `OllamaModelProfile` into the row text: installed/not, size, "tuned here (num_gpu 999)". Reused by the wizard's Models step. |
| `test/.../SettingsPanelRenderTest.kt` | Render the six scenes Part 3 names: HF reference line, missing required row, mid-download, failed row, disk-only verdict line, `Other models` expanded. |
| new `test/.../SettingsModelsSectionTest.kt` | Part 3 rules 1-15 against fakes: reference line only when it differs, word-based state, all spellings removed together, group totals against the bar, `Download`/`Download all` retrying failed rows, a mode switch starting and stopping nothing, deprecated never downloaded, `Other models` counted by digest, and the radio's write contract. |
| new `test/.../SettingsMachineLineTest.kt` | No verdict line when the bars are met, per mode; each axis variant's sentence; recomputed on selection change rather than stored state. |

### Phase 4 — Onboarding wizard

| file | change |
| --- | --- |
| new `onboarding/OnboardingState.kt` | `Stage` enum in the plan's order — NEW, WELCOME, TARGET, MODE, MODELS, VERIFY, LANGUAGES, FILES, CONTEXT, DONE — plus `nextIncomplete()`, the persistence keys, and the rule that a completed step is never re-shown. Pure, no UI. |
| new `onboarding/HardwareProbe.kt` | Reads RAM, free disk, `/api/version`, `/api/tags`; returns a `HardwareReport` the HARDWARE and MODELS steps render. No decisions. |
| new `onboarding/ModelDownloader.kt` | Wraps `pullWithProgress` for the recommended pair, sequential, cancel-safe, progress callbacks with per-model and total bytes. |
| new `onboarding/OnboardingWizard.kt` | `DialogWrapper` + `CardLayout`, one panel per stage, Back/Next driven by `OnboardingState`. |
| new `onboarding/steps/*.kt` | `WelcomeStep`, `TargetStep` (where the models run), `ModeStep` (which models, with chips), `ModelsStep`, `VerifyStep`, `LanguagesStep`, `FilesStep`, `ContextStep`, `DoneStep`. Each takes a narrow callback interface so it can be rendered in isolation. |
| new `ui/actions/OpenSetupAction.kt` | Toolbar "Finish setup"; also the empty state's button. |
| `ui/toolwindow/LocalizePipeToolWindowController.kt` | Open the wizard once when the tool window is first shown and `stage != DONE`; expose `openSetup()` for the action. |
| `plugin.xml` | Register the action in the tool window toolbar group; no `postStartupActivity` — the trigger is the tool window, not IDE start. |
| new `test/.../OnboardingStateTest.kt` | Resume from every stage; a completed step is skipped; dismissal leaves the stage unchanged. |
| new `test/.../OnboardingRenderTest.kt` | Render all nine steps through the platform harness, as `SettingsPanelRenderTest` does. |

### Phase 5 — Empty state and advisory copy

| file | change |
| --- | --- |
| `ui/swing/LocalizePipeSwingPanel.kt` | Empty state variants: no models, models but no languages. One primary action each. A short machine that has models is **not** an empty state: the panel translates and reports failures per row. |
| `.pi/ui` gallery | Scenarios for all three, looked at before the commit. |

### Phase 6 — Language step wiring

| file | change |
| --- | --- |
| `onboarding/steps/LanguagesStep.kt` | Source-language default plus searchable add over 231 languages; writes the same project settings `AddLanguageDialog` writes. Tiers stay out of the page. |
| `test/.../OnboardingRenderTest.kt` | Render with 0, 2 and 231 languages. |

**Phases 3–6 landed 2026-11-24** (`5063bea`, `607a1dc`, `02f8294`). Deviations from the tables above,
each deliberate:

- **Settings Models section is its own class** (`SettingsModelsPanel`), not private methods inside the
  configurable. It owns installed state, per-row actions and the machine line, which is more state than
  a `Configurable` should hold.
- **No "Languages" list on the project settings page.** The wizard (page 6) and the tool window's
  language dialogs already write those keys; a third surface listing them was the least valuable part of
  Part 3 and the riskiest to get wrong. The project page keeps source language + scanning.
- **Page 6 renders the whole catalogue as checkboxes with a search box, in the wizard's own scroll body**
  — no nested `JScrollPane`. A nested viewport painted its content OUTSIDE itself in the gallery render
  twice, and the dialog body already scrolls.
- **Page 6 writes identity mappings** (`translationLocaleTag = tag`). Writing plain `LanguageSettings()`
  serialised to `"languages": {}`: the store drops entries whose fields are all default, so the page's
  entire output vanished. Steering still arrives from the dataset at translation time.
- **Phase 5's "models but no languages" variant is not a separate empty state.** The panel shows rows and
  reports failures per row; only "nothing scanned / no locales" gets the empty state, with one primary
  action.

**Review pass (2026-11-24) found ten blockers, all fixed in `02f8294`.** The two that would have shipped
visibly broken: the empty state could never appear (it was a child of the panel being hidden), and page
6's output was always serialised away. The rest: VerifyPage probed `/api/generate` directly instead of
running the pipeline it claims to verify; `Finish setup` in the tool window opened the Done page; the
info-page skip loop stopped one page short so CONTEXT returned; ModePage ignored a stored Extended and
Continue downgraded it; TargetPage's gate callback was never wired; a failed pull/delete was silent; a
closing settings dialog let a download write into a discarded page; the base-URL field reloaded per
keystroke; and the version floor was enforced only on page 2.

### Phase 7 — Remote Ollama (deferred)

Not built now. Two things in phases 1–6 keep it possible: the gate is one object
(`HardwareRequirements`, now the requirements rather than a gate) that a remote-verification path can replace, and every Ollama call already takes
`baseUrl`.

### Definition of done for the whole rework

- A fresh install on a qualifying machine reaches a successful translation without opening Settings.
- A non-qualifying machine shows the warning, may still proceed, and a genuine resource failure surfaces as the daemon's message on the affected rows.
- No code path references Hugging Face; a stored HF configuration migrates silently once.
- Settings shows two routing choices on the plugin page (single model as the Advanced escape hatch), grouped
  model rows, the language list and source language on the project page, the test panel, and a collapsed Advanced
  group.
- Every screen in the wizard has a render scenario in `.pi/ui` that was looked at.

