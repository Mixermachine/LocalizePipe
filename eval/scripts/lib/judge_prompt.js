#!/usr/bin/env node
/**
 * judge_prompt.js — the judge prompt, in one place.
 *
 * Extracted from judge_cached_cells.js so a worker pool can build exactly the same prompt without
 * importing a script whose module body runs the queue. The prompt is the instrument: any divergence
 * between two producers of it silently makes their verdicts incomparable.
 */

const judgeLib = require('./judge');
const runState = require('./run_state');

function buildJudge(tag, name, model, directive, translations, slotIssues) {
  // The judge is told the direction explicitly, and the language by name AND tag. Two things were
  // wrong before: the source was never named (the corpus is always English), and 436 of 910 cells got
  // a bare code as their name because the dataset's displayName equals the tag (`ja`, `tw`, `lu`) or
  // carries bookkeeping (`Hebrew (Legacy Tag)`), leaving "your own competence in in". So: use the
  // dataset name when it is a real name, fall back to Intl's own language table, and only then to the
  // tag. The tag is always shown, so the 2- or 3-letter code is in the prompt (`de`, `ckb`) and a
  // region/script variant keeps its precision (`zh-TW`, `pt-BR`, `sr-Latn`) instead of collapsing to
  // the bare primary subtag.
  const displayNames = (() => {
    try { return new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }); } catch { return null; }
  })();
  const resolveName = (tag, raw) => {
    const nm = String(raw || '').trim();
    const code = String(tag || '').split('-')[0].toLowerCase();
    const bare = !nm || nm.toLowerCase() === String(tag || '').toLowerCase() || nm.toLowerCase() === code;
    // "Legacy Tag" / "Legacy" is dataset bookkeeping, not a language name, and reads as a caveat.
    const bookkeeping = /\((?:legacy(?: tag)?)\)|^legacy/i.test(nm);
    if (nm && !bare && !bookkeeping) return nm;
    try {
      const v = displayNames ? displayNames.of(tag) : null;
      if (v && v.toLowerCase() !== String(tag || '').toLowerCase()) return v;
    } catch { /* no ICU data for this tag */ }
    return '';
  };
  const resolvedName = resolveName(tag, name);
  const targetLabel = resolvedName ? `${resolvedName} (${tag})` : String(tag);
  const judgeName = resolvedName || String(tag);
  // Rows are numbered, never named. The internal ids carry semantics that contradict the text:
  const withContext = translations.some(t => typeof t.context === 'string' && t.context.trim().length > 0);
  const header = withContext ? '#\tSOURCE\tTARGET\tCONTEXT' : '#\tSOURCE\tTARGET';

  // A count token with no plural variant is plural-incapable by construction: "%d unread messages"
  // renders "1 ungelesene Nachrichten" in German however good the translation is. Flagging that as
  // a model defect measures the corpus, not the model - it produced 7 of 16 majors on German alone.
  // Only counts that govern a noun: "%d views" agrees in number, "Step %1$d of %2$d" and "%d%%" do
  // not, and marking those would tell the judge to excuse a defect that cannot exist.
  const singleFormRows = runState.singleFormRows(translations);
  const rows = translations.map((t, i) => {
    const cells = [String(i + 1), t.source_text, t.normalized_translation];
    if (withContext) {
      const ctx = typeof t.context === 'string' ? t.context.replace(/\s+/g, ' ').trim() : '';
      const mark = runState.isSingleFormRow(t.source_text) ? ' [single-form count: no plural variant supplied]' : '';
      cells.push(ctx + mark);
    }
    return cells.join('\t');
  }).join('\n');
  // Slot issues carry no `message` (token_slots.js reports {type, name, value} / {type, expected,
  // actual}), so printing `i.message` told the judge "deterministic slot corruption" and then showed
  // blank rows — 551 of 910 cells. Render the facts the verifier actually produced.
  const describeIssue = (i) => {
    if (!i || typeof i !== 'object') return String(i);
    const details = Object.entries(i)
      .filter(([k]) => k !== 'type' && k !== 'message')
      .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`);
    return String(i.type || 'issue') + (details.length ? `(${details.join(', ')})` : '');
  };
  const slot = slotIssues.length === 0
    ? `All ${translations.length} strings passed deterministic placeholder/token verification.`
    : `WARNING: ${slotIssues.length} strings had deterministic slot corruption:\n` + slotIssues.map(s => `  - row ${s.row}: ${s.issues.map(describeIssue).join('; ')}`).join('\n');
  return { prompt: `You are an expert localization quality judge for mobile app UI strings, judging a
translation from English (en) into ${targetLabel}.
Target language: ${targetLabel}   Source language: English (en)
Evaluation Model: ${model}
Shipped Steering Directive: "${directive}"

DETERMINISTIC SLOT REPORT:
${slot}

${judgeLib.confidenceBlock(judgeName)}

RUBRIC (0-10 each): lexical_ui_naturalness, grammar_morphology, script_fidelity, placeholder_markup_integrity.
pure_linguistic_score = 0.55*lexical + 0.45*grammar
overall_score = 0.35*placeholder + 0.25*lexical + 0.25*grammar + 0.15*script

TIERS (suggest one): EXCELLENT >=9.0 AND placeholder>=9.5 AND script>=9.5; GOOD >=7.5 AND placeholder>=8.5 AND script>=9.0; ACCEPTABLE >=6.0 AND script>=9.0; else NOT_RECOMMENDED.

DEFECTS: list every row that would embarrass a shipping app.
  "critical" - the string is unusable as shipped: reasoning, commentary or anything that is not the translation;
               corrupted or escaped markup; a lost format token (%d, %s, %1$s, %%%) or currency symbol; wrong language;
               a truncated sentence.
  "major"    - wrong meaning, wrong register, broken grammar, or a mistranslation a user would notice.
  "minor"    - awkward but usable.
Knockout is NOT yours to decide: report the defects, the harness counts them and applies its policy.

TRANSLATIONS (TSV: ${header.replace(/\t/g, '<TAB>')}, one row per string):
${rows}

Refer to a string by its row number. Row numbers label this report only; they are not part of the text
and say nothing about what the string does.

Rows marked [single-form count] contain a count placeholder and only one form was supplied. A
plural-correct rendering is impossible by construction there: do not report plural or singular
agreement on those rows, and do not score them down for it. Judge everything else on them normally.

Return the object with a "single_form_rows" array holding those row numbers.

Think as long as the judgement needs; output ONLY the JSON object, with no prose around it.

Respond with ONLY valid JSON:
{"target_tag":"${tag}","scores":{"lexical_ui_naturalness":n,"grammar_morphology":n,"script_fidelity":n,"placeholder_markup_integrity":n},"pure_linguistic_score":n,"overall_score":n,"tier":"...","language_confidence":n,"evaluation_confidence":n,"single_form_rows":[${singleFormRows.join(',')}],"defects":[{"row":n,"severity":"critical|major|minor","kind":"short label","note":"..."}],"summary_notes":"..."}`,
    singleFormRows };
}

module.exports = { buildJudge };
