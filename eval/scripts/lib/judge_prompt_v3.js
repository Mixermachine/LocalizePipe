#!/usr/bin/env node
/**
 * judge_prompt_v3.js — the blind prompt for the row-status instrument.
 *
 * Two things are deliberately absent: the family that produced the translation, and the steering directive
 * that was supplied. Both leak the evaluation arm into the judgement — the family invites a prior in the
 * very comparison we are running, and the directive lets the judge grade compliance with wording the
 * translation may never have received. The target language stays, because a judge cannot decide whether
 * text is German without being told it should be German.
 *
 * The deterministic report is presented as facts, not as proof: the judge is told not to repeat it, and
 * not to infer correctness from its silence.
 */

const v3 = require('./judge_v3');
const runState = require('./run_state');

function scriptFacts(tag, rows) {
  const expected = v3.expectedScripts(tag);
  const header = expected
    ? `EXPECTED_SCRIPTS: ${expected.join(', ')} (from the tag "${tag}")`
    // The observed column is a fact about the text, so it is shown even when no script is expected.
    : `EXPECTED_SCRIPTS: not specified by the tag — do not infer a language from script.`;
  return {
    header,
    column: (row) => {
      const obs = v3.observedScripts(row.normalized_translation);
      const parts = Object.entries(obs).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([s, p]) => `${s} ${Math.round(p * 100)}%`);
      return parts.join(' ') || 'no letters';
    },
  };
}

function deterministicReport(findings, rowCount) {
  if (!findings || !findings.length) {
    return `DETERMINISTIC CHECKS: no mechanical finding on these ${rowCount} rows.\nThese are limited mechanical facts, not a complete correctness assessment: silence means the mechanical checks found nothing, not that the text is correct.`;
  }
  const lines = findings.map(f => `  - row ${f.row}: ${f.issues.map(i => (i.value ? `${i.type}(${i.value})` : i.type)).join('; ')}`);
  return `DETERMINISTIC CHECKS: ${findings.length} of ${rowCount} rows have a mechanical fault (one line per row below).\nThese are limited mechanical facts, not a complete correctness assessment. Do not report the same finding again.\nAbsence of a reported issue does not prove that markup, placeholders, language or meaning are correct.\n${lines.join('\n')}`;
}

function buildV3Judge({ tag, displayName, rows, findings, rowCount }) {
  // The dataset names 111 of 230 languages by tag alone; a judge told the target is "ja" has no language
  // to check the text against. Resolved here so both instruments name the language the same way.
  const label = require('./language_names').resolveLanguageName(tag, displayName).name;
  const scripts = scriptFacts(tag, rows);
  // One JSON object per row, not a tab-separated table. A TSV cannot survive this corpus: one source row
  // and 1,130 target rows contain newlines, so the table breaks into unnumbered visual rows and the judge
  // labels the wrong text. JSON escapes the newline and keeps exactly one object per line.
  const body = rows.map((row, i) => {
    const rec = { r: i + 1, src: row.source_text, tgt: row.normalized_translation };
    // Context is why two rows both reading "Close" are distinguishable; without it the judge guesses.
    if (row.context) rec.ctx = row.context;
    if (scripts.column) rec.scripts = scripts.column(row);
    return JSON.stringify(rec);
  }).join('\n');
  const header = 'Each line below is one JSON object for one row: r (row number), src (source), tgt (target)'
    + (scripts.column ? ', scripts (observed script share), ' : ', ')
    + 'ctx (placement where the corpus supplies one).';

  // The harness computes which rows have only one supplied form; a plural-agreement complaint on such a
  // row is impossible by construction, so the judge is told rather than left to invent one.
  const singleForms = runState.singleFormRows(rows);
  const singleFormNote = singleForms.length
    ? `ROWS WITH A SINGLE SUPPLIED FORM: ${singleForms.join(', ')} — a plural-agreement defect is impossible on these rows; judge them on meaning and register only.\n`
    : '';
  return {
    prompt: `You are an expert localization quality judge for mobile app UI strings, judging a
translation from English (en) into ${label}.
Target language: ${label}   Source language: English (en)
${scripts.header}

${header}
${body}

${singleFormNote}${deterministicReport(findings, rowCount)}

Judge every row independently. Use one status per row:
- ok: no material defect.
- critical: unusable as shipped — wrong language or no target-language translation; commentary or
  reasoning instead of a translation; truncation; runtime-breaking format corruption; changed currency
  or number; or a meaning error that changes an action, negation, price, legal obligation, privacy or
  safety outcome.
- major: material wrong meaning or omission, grammar that impedes understanding, or clearly inappropriate
  register, but not covered by critical.
- minor: meaning and user task remain intact; only naturalness, style or polish is affected.
- uncertain: you cannot defend a judgement in this language. Do not convert uncertainty into ok.

Use one primary reason code per defective row:
wrong_language | untranslated | not_translation | meaning | omission | grammar | register | truncation |
currency_or_number | format_markup | other

Add up to two secondary codes in "also" only when the row has a second, distinct problem. Give, for each
code, the shortest exact span of the TARGET row that demonstrates it (for a defect of absence, give the
source span instead). Minor style preference alone is not a defect. Do not repeat a deterministic finding
as your own; the harness merges the two.

If at least 80% of rows are wrong_language or untranslated, return the language_failure form with counts
and row ranges instead of ${rowCount} row entries. Those rows count as critical in the harness.

Return ONLY JSON, no prose around it.

Normal cell:
{"target_tag":"${tag}","status":"scored","language_confidence":0-10,
 "rows":[{"r":1,"v":"ok"},{"r":24,"v":"critical","code":"currency_or_number","evidence":"€%s"},
         {"r":38,"v":"major","code":"meaning","evidence":"Während eines Radiosenders",
          "also":[{"code":"register","evidence":"Du"}]}]}

Every row from 1 to ${rowCount} must appear exactly once.

Whole-cell language failure:
{"target_tag":"${tag}","status":"language_failure","rows_reviewed":${rowCount},
 "counts":{"critical":40,"major":2,"minor":1,"uncertain":1},
 "wrong_language_rows":[[1,35]],"untranslated_rows":[[36,40]],"uncertain_rows":[[41,41]],
 "language_confidence":0-10}

Rules for this form: counts must sum to ${rowCount}; ranges are inclusive, must not overlap, and each row
appears in at most one of them; every row in wrong_language_rows or untranslated_rows is critical, so
counts.critical must be at least the number of rows listed there.

Quotation style: localised quotation marks around a preserved tag are correct style, and the tag itself is
what must survive unchanged.`,
  };
}

module.exports = { buildV3Judge, scriptFacts, deterministicReport };
