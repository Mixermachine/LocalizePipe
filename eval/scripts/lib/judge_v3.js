#!/usr/bin/env node
/**
 * judge_v3.js — the v3 instrument: row statuses in, a judge-derived usability index out.
 *
 * The judge labels rows; everything numeric here is computed by us. Two rules hold the design together:
 *
 *   1. the index is a function of row severities only (codes, spans and confidence never move it);
 *   2. one row is one defect — the highest severity wins, and no row can be counted twice.
 *
 * The index is NOT a calibrated measurement of translation quality. It is the share of a cell a human
 * could ship without repair, and it is only meaningful in strata where the judge has been validated.
 *
 *   ok    = N − C − M − m − U
 *   score = 10 × (ok + 0.5·m) / N
 *   veto  = C > 0
 */

const STATUSES = ['ok', 'critical', 'major', 'minor', 'uncertain'];
const SEVERITIES = ['critical', 'major', 'minor'];
const CODES = [
  'wrong_language', 'untranslated', 'not_translation', 'meaning', 'omission',
  'grammar', 'register', 'truncation', 'currency_or_number', 'format_markup', 'other',
];
// A defect of absence cannot be evidenced by a span of the target: it is evidenced by the source, or by
// the row being short. One cannot demand a target substring that does not exist.
const ABSENCE_CODES = new Set(['omission', 'truncation']);
// A finding about a FORMAT TOKEN is evidenced by the token, and that token may live only in the source: row 37 is
// "Version %1$s available\nRelease: %2$s\n", and a target that translates the label can never contain the English span.
// Demanding a target anchor there rejected the whole verdict - 42 attempts across 27 tags - and lost rows that were
// correctly judged. Such evidence is accepted from either side, but ONLY when the cited span actually contains a
// placeholder; a prose citation still has to be in the target.
// Narrowed to `format_markup`: a currency/number span survives translation and always has a target anchor, so widening it
// would let a pure markup citation be filed under a currency code.
const FORMAT_CODES = new Set(['format_markup']);
// `$5` was in the first version and matched any price in ordinary prose. Only placeholder syntax counts.
const PLACEHOLDER = /(%\d*\$?[sdif]|\{\d+\}|<xliff:g\b)/;
const isTokenEvidence = (needle) => PLACEHOLDER.test(needle);
const RANK = { critical: 3, major: 2, minor: 1 };

// ---------------------------------------------------------------- text and script facts
const normalizeText = (s) => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim();

const SCRIPT_RANGES = [
  ['Latin', /[\u0041-\u005A\u0061-\u007A\u00C0-\u024F\u1E00-\u1EFF\u0100-\u017F\u0180-\u024F]/],
  ['Cyrillic', /[\u0400-\u04FF\u0500-\u052F]/],
  ['Greek', /[\u0370-\u03FF\u1F00-\u1FFF]/],
  ['Armenian', /[\u0530-\u058F]/],
  ['Hebrew', /[\u0590-\u05FF]/],
  ['Arabic', /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/],
  ['Syriac', /[\u0700-\u074F]/],
  ['Thaana', /[\u0780-\u07BF]/],
  ['Nko', /[\u07C0-\u07FF]/],
  ['Devanagari', /[\u0900-\u097F]/],
  ['Bengali', /[\u0980-\u09FF]/],
  ['Gurmukhi', /[\u0A00-\u0A7F]/],
  ['Gujarati', /[\u0A80-\u0AFF]/],
  ['Oriya', /[\u0B00-\u0B7F]/],
  ['Tamil', /[\u0B80-\u0BFF]/],
  ['Telugu', /[\u0C00-\u0C7F]/],
  ['Kannada', /[\u0C80-\u0CFF]/],
  ['Malayalam', /[\u0D00-\u0D7F]/],
  ['Sinhala', /[\u0D80-\u0DFF]/],
  ['Thai', /[\u0E00-\u0E7F]/],
  ['Lao', /[\u0E80-\u0EFF]/],
  ['Tibetan', /[\u0F00-\u0FFF]/],
  ['Myanmar', /[\u1000-\u109F]/],
  ['Georgian', /[\u10A0-\u10FF]/],
  ['Hangul', /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/],
  ['Ethiopic', /[\u1200-\u137F]/],
  ['Cherokee', /[\u13A0-\u13FF]/],
  ['Khmer', /[\u1780-\u17FF]/],
  ['Mongolian', /[\u1800-\u18AF]/],
  ['Han', /[\u2E80-\u2FFF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/],
  ['Vai', /[\uA500-\uA63F]/],
  ['Adlam', /[\u{1E900}-\u{1E95F}]/u],
];

/** Unicode script proportions for a string, ignoring digits, punctuation and whitespace. */
function observedScripts(text) {
  const counts = {};
  let letters = 0;
  for (const ch of String(text || '').normalize('NFC')) {
    if (!/\p{L}/u.test(ch)) continue;
    letters += 1;
    let hit = 'Other';
    for (const [name, re] of SCRIPT_RANGES) { if (re.test(ch)) { hit = name; break; } }
    counts[hit] = (counts[hit] || 0) + 1;
  }
  if (!letters) return {};
  const out = {};
  for (const [name, n] of Object.entries(counts)) out[name] = Number((n / letters).toFixed(2));
  return out;
}

const TAG_SCRIPT = {
  Latn: 'Latin', Cyrl: 'Cyrillic', Arab: 'Arabic', Hebr: 'Hebrew', Deva: 'Devanagari', Beng: 'Bengali',
  Guru: 'Gurmukhi', Gujr: 'Gujarati', Orya: 'Oriya', Taml: 'Tamil', Telu: 'Telugu', Knda: 'Kannada',
  Mlym: 'Malayalam', Sinh: 'Sinhala', Thai: 'Thai', Laoo: 'Lao', Tibt: 'Tibetan', Mymr: 'Myanmar',
  Geor: 'Georgian', Hang: 'Hangul', Kore: 'Hangul', Ethi: 'Ethiopic', Khmr: 'Khmer', Mong: 'Mongolian',
  Syrc: 'Syriac', Thaa: 'Thaana', Nkoo: 'Nko', Adlm: 'Adlam', Vaii: 'Vai', Hans: 'Han', Hant: 'Han',
  Grek: 'Greek', Armn: 'Armenian', Cher: 'Cherokee',
};

/**
 * Expected script comes from the tag's own script subtag (`bjn-Arab`, `cnr-Cyrl`) and never from a guess
 * about the language. When the tag carries no subtag, the answer is `null` and no script gate applies —
 * a script heuristic must not invent a language, especially for same-script languages.
 */
function expectedScripts(tag) {
  const parts = String(tag || '').split('-');
  for (const p of parts.slice(1)) {
    const hit = TAG_SCRIPT[p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()];
    if (hit) return [hit];
  }
  return null;
}

/**
 * Per-row script gate. A cell-level join made every row pass, which is why the gate never fired: one row
 * cannot be "mostly Latin" when the other 43 are Georgian.
 */
function scriptGateCell(tag, rows) {
  const expected = expectedScripts(tag);
  if (!expected) return { applicable: false };
  const failing = [];
  rows.forEach((r, i) => {
    const obs = observedScripts(r.normalized_translation);
    const inside = expected.reduce((n, s) => n + (obs[s] || 0), 0);
    if (inside < 0.2) failing.push(i + 1);
  });
  return {
    applicable: true, expected, row_count: rows.length, rows_failing: failing.length,
    failing_rows: failing.slice(0, 20),
    failed: rows.length > 0 && failing.length / rows.length >= 0.8,
  };
}

/** A deterministic gate, not a language claim: >80 % of letters outside the expected script. */
function scriptGate(tag, text) {
  const expected = expectedScripts(tag);
  if (!expected) return { applicable: false };
  const obs = observedScripts(text);
  const inside = expected.reduce((n, s) => n + (obs[s] || 0), 0);
  return { applicable: true, expected, observed: obs, inside: Number(inside.toFixed(2)), failed: inside < 0.2 };
}

// ---------------------------------------------------------------- deterministic merge
/**
 * v3 policy: what a mechanical finding costs. This is data, not code, so it can be versioned and argued
 * with; `eval/judge_policy_v3.json` is authoritative and this table is the default.
 */
const DEFAULT_DETERMINISTIC_SEVERITY = {
  missing: 'critical', 'added-token': 'critical', 'added-tag': 'critical', reordered: 'critical',
  'tag-mismatch': 'critical', 'tag-count-mismatch': 'critical', 'currency-detached': 'critical',
  'positional-index-mismatch': 'critical', 'icu-structure-mismatch': 'critical',
  'escaped-percent-lost': 'major',
};

const unknownIssueTypes = new Set();
function severityForIssue(type, policy) {
  const map = (policy && policy.deterministic_severity) || DEFAULT_DETERMINISTIC_SEVERITY;
  const chosen = map[type];
  if (!SEVERITIES.includes(chosen)) unknownIssueTypes.add(String(type));
  return SEVERITIES.includes(chosen) ? chosen : 'major';
}
const takeUnknownIssueTypes = () => [...unknownIssueTypes];

// ---------------------------------------------------------------- validation
const isInt = (n) => Number.isInteger(n);

/**
 * Validate one raw answer. Returns `{ok:true, rows, status}` or `{ok:false, errors}` — a malformed answer
 * is rejected rather than repaired, because a repaired answer is a verdict nobody wrote.
 */
function parseAnswer(raw, { rowCount, targets, sources, policy, tag }) {
  const warnings = [];
  const errors = [];
  const evidenceErrors = [];
  let body = raw;
  if (typeof raw === 'string') {
    try { body = require('./judge').extractJson(raw); } catch (e) { return { ok: false, errors: [`not JSON: ${e.message}`] }; }
  }
  if (!body || typeof body !== 'object') return { ok: false, errors: ['not an object'] };
  // An answer labelled for another language is not an answer about this cell, however well its evidence
  // happens to match.
  if (tag && body.target_tag && String(body.target_tag) !== String(tag)) {
    return { ok: false, errors: [`target_tag ${JSON.stringify(body.target_tag)} is not this cell (${tag})`] };
  }

  const targetAt = (r) => normalizeText(targets && targets[r - 1]);
  const sourceAt = (r) => normalizeText(sources && sources[r - 1]);

  if (body.status === 'language_failure') {
    const counts = body.counts || {};
    const keys = ['critical', 'major', 'minor', 'uncertain'];
    for (const k of keys) if (!isInt(counts[k]) || counts[k] < 0) errors.push(`counts.${k} must be a non-negative integer`);
    // The harness owns these totals: it recomputes them from the ranges and the rows. A judge that
    // miscounts is sloppy, not unusable, and rejecting the answer spent a retry on a redundant field.
    if (!isInt(body.rows_reviewed)) errors.push('rows_reviewed must be an integer');
    else if (body.rows_reviewed !== rowCount) warnings.push(`judge said rows_reviewed ${body.rows_reviewed}, harness counts ${rowCount}`);
    const total = keys.reduce((n, k) => n + (isInt(counts[k]) ? counts[k] : 0), 0);
    if (total !== rowCount) warnings.push(`judge's counts sum to ${total}, harness counts ${rowCount}`);
    const ranges = ['wrong_language_rows', 'untranslated_rows', 'uncertain_rows'];
    const listed = { wrong_language_rows: 0, untranslated_rows: 0, uncertain_rows: 0 };
    for (const key of ranges) {
      if (body[key] != null && !Array.isArray(body[key])) errors.push(`${key} must be an array of [from,to] pairs`);
    }
    const seen = new Set();
    for (const key of ranges) {
      const pairs = Array.isArray(body[key]) ? body[key] : [];
      for (const pair of pairs) {
        if (!Array.isArray(pair)) { errors.push(`${key}: every entry must be a [from,to] pair`); continue; }
        if (!Array.isArray(pair) || pair.length !== 2 || !isInt(pair[0]) || !isInt(pair[1])) { errors.push(`${key}: range must be [from,to]`); continue; }
        const [a, b] = pair;
        if (a < 1 || b > rowCount || a > b) { errors.push(`${key}: range ${a}-${b} outside 1..${rowCount}`); continue; }
        for (let r = a; r <= b; r++) {
          if (seen.has(r)) errors.push(`row ${r} listed twice`);
          seen.add(r);
          listed[key] += 1;
        }
      }
    }
    // Every wrong-language or untranslated row is critical; extra criticals (truncation, format) are
    // allowed and simply are not listed as language rows.
    if (counts.critical < listed.wrong_language_rows + listed.untranslated_rows) {
      if (errors.length === 0) errors.push(`critical count ${counts.critical} < wrong_language+untranslated rows ${listed.wrong_language_rows + listed.untranslated_rows}`);
    }
    if (listed.uncertain_rows !== counts.uncertain) {
      if (errors.length === 0) errors.push(`uncertain count ${counts.uncertain} ≠ listed uncertain rows ${listed.uncertain_rows}`);
    }
    // The form is only allowed when the cell really is a whole-cell language failure; otherwise a judge
    // could avoid 44 row judgements by declaring one.
    const languageFailing = listed.wrong_language_rows + listed.untranslated_rows;
    if (rowCount > 0 && languageFailing / rowCount < 0.8) {
      errors.push(`language_failure needs >=80% of rows wrong_language or untranslated (${languageFailing}/${rowCount})`);
    }
    if (errors.length) return { ok: false, errors };
    return {
      ok: true,
      status: 'language_failure',
      rows: [{ r: 0, v: 'language_failure', counts }],
      languageRows: {
        wrong: listed.wrong_language_rows,
        untranslated: listed.untranslated_rows,
        uncertain: listed.uncertain_rows,
      },
      warnings,
    };
  }

  if (body.status !== 'scored') return { ok: false, errors: [`status must be "scored" or "language_failure", got ${JSON.stringify(body.status)}`] };
  if (!Array.isArray(body.rows)) return { ok: false, errors: ['rows is not an array'] };
  if (body.rows.length !== rowCount) errors.push(`rows length ${body.rows.length} ≠ ${rowCount}`);

  const seen = new Set();
  const rows = [];
  for (const entry of body.rows) {
    if (!entry || typeof entry !== 'object') { errors.push('row entry is not an object'); continue; }
    const r = entry.r;
    if (!isInt(r) || r < 1 || r > rowCount) { errors.push(`row ${JSON.stringify(r)} out of 1..${rowCount}`); continue; }
    if (seen.has(r)) errors.push(`row ${r} appears twice`);
    seen.add(r);
    let v = entry.v;
    if (!STATUSES.includes(v)) { errors.push(`row ${r}: status ${JSON.stringify(v)} not in ${STATUSES.join('|')}`); continue; }

    const codes = [];
    // Three behaviours, stated once: `ok` must not carry a code; `uncertain` needs none but may name one
    // (it is a hint, not a finding); every other status must name a defect. The old `else if` was
    // attached to a two-status condition, so `uncertain` fell into the `ok` branch and was rejected.
    if (v === 'ok') {
      if (entry.code != null) errors.push(`row ${r}: ok must not carry a code`);
    } else if (entry.code != null) {
      if (!CODES.includes(entry.code)) errors.push(`row ${r}: code ${JSON.stringify(entry.code)} not allowed`);
      else codes.push({ code: entry.code, evidence: entry.evidence == null ? null : String(entry.evidence), source: 'judge' });
    } else if (v !== 'uncertain') {
      errors.push(`row ${r}: code ${JSON.stringify(entry.code)} not allowed`);
    }
    const also = entry.also == null ? [] : entry.also;
    if (!Array.isArray(also)) errors.push(`row ${r}: also must be an array`);
    else if (also.length > 2) errors.push(`row ${r}: also has ${also.length} entries, max 2`);
    else for (const extra of also) {
      if (!extra || !CODES.includes(extra.code)) { errors.push(`row ${r}: also code invalid`); continue; }
      if (v === 'ok') errors.push(`row ${r}: ok must not carry also`);
      const ev = extra.evidence == null ? null : String(extra.evidence);
      const norm = ev == null ? null : ev.replace(/\s+/g, ' ').trim();
      // Same code with different evidence is a second defect of the same kind — a string can lose one
      // placeholder and mangle another. Only an identical claim is collapsed; severity is per row, so a
      // repeat can never inflate a score either way.
      const sameClaim = codes.some(c => c.code === extra.code
        && (c.evidence == null ? null : String(c.evidence).replace(/\s+/g, ' ').trim()) === norm);
      if (sameClaim) warnings.push(`row ${r}: the same ${extra.code} claim was stated twice and kept once`);
      else codes.push({ code: extra.code, evidence: ev, source: 'judge' });
    }

    // Evidence must be verbatim somewhere real. A defect of absence is evidenced by the *source* text that
    // did not make it; a defect of presence by the target text that is wrong. A span that appears in
    // neither is fabricated, and accepting it made the whole rule decorative.
    const target = targetAt(r);
    const source = sourceAt(r);
    const dropClaims = [];
    for (const c of codes) {
      const needle = c.evidence == null ? '' : normalizeText(c.evidence);
      if (needle === '') {
        // An absence may be cited by nothing at all (the row is simply short); anything else needs a span.
        // A claim with no span cannot be checked, so it is dropped rather than failing the whole answer:
        // 43 verifiable rows should not be discarded because one finding came without its citation.
        if (!ABSENCE_CODES.has(c.code) && v !== 'uncertain') {
          dropClaims.push(c.code);
          continue;
        }
        continue;
      }
      // A judge that quotes a span together with a stray quote or bracket is citing real text. Trying the
      // trimmed variants costs nothing and keeps a correct diagnosis from being thrown away; the content
      // still has to occur verbatim inside the row.
      const variants = [needle];
      const trimmed = needle.replace(/^[\s"'“‘([]+/, '').replace(/[\s"'”’)\]]+$/, '');
      if (trimmed && trimmed !== needle) variants.push(trimmed);
      const inTarget = variants.some(v => target.includes(v));
      const inSource = source !== '' && variants.some(v => source.includes(v));
      if (inTarget && !target.includes(needle)) warnings.push(`row ${r}: evidence cited with extra punctuation around a real span`);
      if (ABSENCE_CODES.has(c.code)) {
        if (!inSource && !inTarget) errors.push(`row ${r}: absence evidence ${JSON.stringify(c.evidence)} is in neither the source nor the target row`);
      } else if (FORMAT_CODES.has(c.code) && isTokenEvidence(needle) && inSource
                 // The token must actually be in trouble: if every cited placeholder survives verbatim in the target, the
                 // target IS citable and a source anchor would let a correct translation be labelled critical.
                 && (needle.match(new RegExp(PLACEHOLDER.source, 'g')) || []).some(tok => !target.includes(tok))) {
        // Accepted: a placeholder claim anchored in the source. Recorded as a warning so the corpus shows how often it
        // happens rather than hiding the relaxation.
        warnings.push(`row ${r}: ${c.code} evidenced from the source on a placeholder span`);
      } else if (!inTarget) {
        evidenceErrors.push({ row: r, message: `row ${r}: evidence ${JSON.stringify(c.evidence)} is not in the target row` });
      }
    }
    if (dropClaims.length) {
      for (const code of dropClaims) {
        const i = codes.findIndex(c => c.code === code && (c.evidence == null || String(c.evidence).trim() === ''));
        if (i >= 0) codes.splice(i, 1);
      }
      warnings.push(`row ${r}: dropped ${dropClaims.length} claim(s) that cited no evidence span`);
      // Every claim that justified this severity is gone. Keeping the severity would veto the cell on a
      // finding nobody can check; dropping to `uncertain` says what is true — this row could not be judged.
      if (!codes.length && v !== 'ok' && v !== 'uncertain') {
        warnings.push(`row ${r}: severity ${v} removed with its evidence — row is uncertain`);
        v = 'uncertain';
      }
    }
    rows.push({ r, v, codes });
  }
  if (seen.size !== rowCount) errors.push(`only ${seen.size} distinct rows, expected ${rowCount}`);
  // One unverifiable span is a doubt about one row, not grounds to discard 43 verifiable ones: the judge
  // quoted text that is not in that row, so that row becomes `uncertain` and says why. Two or more means the
  // judge is systematically mislabelling rows, and then the whole answer is worthless.
  if (evidenceErrors.length === 1 && !errors.length) {
    const only = evidenceErrors[0];
    const row = rows.find(x => x.r === only.row && x.v !== 'language_failure');
    if (row) {
      row.v = 'uncertain';
      row.codes = [{ code: 'unverifiable_evidence', source: 'harness', note: only.message }];
      warnings.push(`${only.message} — row demoted to uncertain, the other rows kept`);
      evidenceErrors.length = 0;
    }
  }
  if (evidenceErrors.length) errors.push(...evidenceErrors.map(e => e.message));
  if (errors.length) return { ok: false, errors };
  return { ok: true, status: 'scored', rows, warnings };
}

// ---------------------------------------------------------------- merge and index
/**
 * Merge the judge's rows with deterministic findings. Both sources may speak about the same row; the row
 * keeps one severity (the highest) and all codes, and `veto_source` records which source said *critical* —
 * not which sources mentioned the row.
 */
function mergeRows(judgeRows, deterministicByRow, policy) {
  const det = deterministicByRow || new Map();
  const out = [];
  for (const row of judgeRows) {
    if (row.v === 'language_failure') { out.push(row); continue; }
    const codes = [...(row.codes || [])];
    const found = det.get(row.r) || [];
    let detSeverity = null;
    for (const f of found) {
      const sev = severityForIssue(f.type, policy);
      if (!detSeverity || RANK[sev] > RANK[detSeverity]) detSeverity = sev;
      if (!codes.some(c => c.code === f.type)) codes.push({ code: f.type, evidence: null, source: 'deterministic' });
    }
    const winners = [];
    // An abstention stays an abstention unless the deterministic side found a *critical* fault: a
    // mechanical break is a fact, but a major finding cannot convert "I cannot judge this" into a grade.
    if (row.v === 'uncertain') {
      if (detSeverity === 'critical') winners.push('critical');
      else { out.push({ r: row.r, v: 'uncertain', codes, veto_source: null, severities_reported: ['uncertain'] }); continue; }
    } else if (row.v !== 'ok') winners.push(row.v);
    if (detSeverity) winners.push(detSeverity);
    const severity = winners.sort((a, b) => RANK[b] - RANK[a])[0] || row.v;
    const judgeCritical = row.v === 'critical';
    const detCritical = detSeverity === 'critical';
    const veto_source = judgeCritical && detCritical ? 'both' : judgeCritical ? 'judge' : detCritical ? 'deterministic' : null;
    out.push({
      r: row.r,
      v: severity,
      codes,
      veto_source,
      severities_reported: [...new Set([row.v, detSeverity].filter(x => x && x !== 'ok' && x !== 'uncertain'))],
    });
  }
  return out;
}

/** The index. Rows only: codes, spans and confidence cannot move it. */
function indexOf(rows, rowCount, options = {}) {
  const N = rowCount;
  const minorCredit = Number.isFinite(options.minorCredit) ? options.minorCredit : 0.5;
  let C = 0, M = 0, m = 0, U = 0;
  let vetoJudge = false, vetoDet = false;
  // A row may not be counted twice, and a list longer than the cell is a producer bug, not a score.
  const seen = new Set();
  for (const row of rows) {
    if (row.v !== 'language_failure') {
      if (seen.has(row.r)) throw new Error(`indexOf: row ${row.r} appears twice`);
      seen.add(row.r);
    }
    if (row.v === 'language_failure') {
      const c = row.counts || {};
      C += c.critical || 0; M += c.major || 0; m += c.minor || 0; U += c.uncertain || 0;
      if ((c.critical || 0) > 0) vetoJudge = true;
      continue;
    }
    if (row.v === 'critical') C += 1;
    else if (row.v === 'major') M += 1;
    else if (row.v === 'minor') m += 1;
    else if (row.v === 'uncertain') U += 1;
    if (row.veto_source === 'judge' || row.veto_source === 'both') vetoJudge = true;
    if (row.veto_source === 'deterministic' || row.veto_source === 'both') vetoDet = true;
  }
  const ok = N - C - M - m - U;
  if (ok < 0) throw new Error(`indexOf: rows exceed N (${ok} left of ${N})`);
  const score = Math.round((10 * (ok + minorCredit * m)) / N * 100) / 100;
  // A veto with a threshold of one row means a single contested row condemns a language, and with 44
  // rows that is nearly always true: German scored 8.98 and could never be GREEN. `criticalVetoShare`
  // makes the veto a rate, so one bad row in forty-four is reported as a defect rather than a verdict.
  // `criticalVetoShare: 0` restores the old any-critical behaviour exactly.
  const vetoShare = Number.isFinite(options.criticalVetoShare) ? options.criticalVetoShare : 0;
  const veto = C > 0 && (C / N >= vetoShare);
  return {
    N, ok, C, M, m, U,
    score,
    veto,
    veto_share_threshold: vetoShare,
    critical_share: Number((C / N).toFixed(4)),
    veto_source: veto ? (vetoJudge && vetoDet ? 'both' : vetoJudge ? 'judge' : vetoDet ? 'deterministic' : null) : null,
    uncertain_share: Number((U / N).toFixed(3)),
  };
}

/**
 * The colour a language gets. First match wins; the order is part of the definition, not an accident.
 * GREEN needs both a score and a veto-free record, and three cells, because one cell must not decide a
 * language.
 */
/**
 * The colour a language gets, decided per family.
 *
 * A family is proposed by its own record: its median cell score, its own veto-free rate, its own uncertain
 * share, and at least `min_cells` judged cells. Nothing is pooled across families, because a clean family
 * must not pay for another family's failures — and, more importantly, must not be *credited* with them.
 *
 * Cells are `{ family, score, veto, U, N, wrong_language_rows, abstain }`.
 */
function colourFor({ cells, thresholds }) {
  const t = thresholds || {};
  const greenScore = t.green_score ?? 9.0;
  const greenVetoFree = t.green_veto_free ?? 0.8;
  const redScore = t.red_score ?? 7.0;
  const redWrongLanguage = t.red_wrong_language ?? 0.2;
  const greyUncertain = t.grey_uncertain ?? 0.1;
  const minCells = t.min_cells ?? 3;

  if (!cells || !cells.length) return { colour: 'GREY', reason: 'no judgeable cell' };

  const median = (arr) => {
    const a = [...arr].sort((x, y) => x - y);
    const mid = Math.floor(a.length / 2);
    // [6,6,10,10] is 8, not 10: the upper-middle value silently favours the better half.
    return a.length % 2 ? a[mid] : Number(((a[mid - 1] + a[mid]) / 2).toFixed(4));
  };
  const byFamily = new Map();
  for (const c of cells) {
    if (!byFamily.has(c.family)) byFamily.set(c.family, []);
    byFamily.get(c.family).push(c);
  }

  // A family's cleanliness is measured over its *rows*, not over how many cells it happens to have.
  // `vetoFree` divided by the cell count, and with one cell per family-language that fraction could only
  // be 0 or 1: a threshold such as 0.8 silently meant "all", while looking tolerant.
  const stats = [...byFamily.entries()].map(([family, list]) => {
    const rows = list.reduce((n, c) => n + (c.N || 0), 0) || 1;
    // A missing C is not a small number, it is a missing input: reconstructing it from the veto boolean
    // turned C=3 into 1 and made a 6.8% cell look like 2.3% and therefore GREEN.
    const criticalRows = list.reduce((n, c) => {
      if (!Number.isFinite(c.C)) throw new Error('colourFor: cell passed without C (critical row count)');
      return n + c.C;
    }, 0);
    return {
      family,
      cells: list.length,
      score: median(list.map(c => c.score)),
      criticalShare: Number((criticalRows / rows).toFixed(4)),
      criticalRows,
      rows,
      vetoFree: list.filter(c => !c.veto).length / list.length,
      uncertainShare: list.reduce((n, c) => n + (c.U || 0), 0) / rows,
      wrongLanguage: list.reduce((n, c) => n + (c.wrong_language_rows || 0), 0) / rows,
      abstain: list.some(c => c.abstain),
    };
  });

  // Abstention is a property of a cell, not an average: one cell where the judge could not judge 10% of
  // the rows makes the family's record provisional for that language.
  for (const s of stats) {
    const worst = Math.max(...byFamily.get(s.family).map(c => (c.U || 0) / (c.N || 1)));
    if (worst >= greyUncertain) s.abstain = true;
  }
  // `min_cells` counts the language's judged cells, not the cells per family: an evaluation gives each
  // family one cell per language, so a per-family minimum would make every language GREY forever.
  const totalCells = cells.length;
  // `min_cells` must count the cells that can actually speak: one clean cell plus two abstentions used
  // to satisfy a minimum of three and colour a language from a single judgement.
  const speaking = stats.filter(s => !s.abstain);
  const speakingCells = speaking.reduce((n, s) => n + s.cells, 0);
  const eligible = speakingCells >= minCells ? speaking : [];
  const detail = { families: stats, best: null };

  // Colour is a rule, not a ranking. Picking the highest median first let a 9.4 family that fails the
  // veto-free requirement hide a 9.1 family that passes it, and then reported the language RED — the
  // one statement ("none of these families passed") that must never be made by accident.
  const greenMaxCritical = Number.isFinite(t.green_max_critical_share) ? t.green_max_critical_share : 0;
  const rankOf = (s) => {
    if (s.score < redScore || s.wrongLanguage > redWrongLanguage) return 0;         // RED
    // Compare the raw ratio: the displayed value is rounded to 4 decimals, and a rounded value can sit
    // exactly on a boundary that the real ratio does not meet.
    if (s.score >= greenScore && s.criticalRows / s.rows <= greenMaxCritical) return 3;  // GREEN
    return 2;                                                                        // AMBER
  };
  const graded = eligible.map(s => ({ ...s, rank: rankOf(s) }))
    .sort((a, b) => b.rank - a.rank || b.score - a.score || a.family.localeCompare(b.family));
  const chosen = graded[0] || null;

  if (!chosen) {
    const why = stats.some(s => s.abstain) ? `a proposed family abstains (script gate or uncertain rows); ${speakingCells} cell(s) still speak`
      : speakingCells < minCells ? `${speakingCells} usable judged cell(s), fewer than min_cells ${minCells}` : 'no family could be scored';
    return { colour: 'GREY', reason: why, ...detail, totalCells };
    return { colour: 'GREY', reason: why, ...detail };
  }
  detail.best = chosen;
  if (chosen.uncertainShare >= greyUncertain) return { colour: 'GREY', reason: `best family uncertain ${(chosen.uncertainShare * 100).toFixed(1)}%`, ...detail };
  // A passing family that is not the highest scorer is stated, not hidden.
  const higherScoring = eligible.filter(s => s.score > chosen.score && rankOf(s) < chosen.rank).map(s => `${s.family} ${s.score}`);
  const note = higherScoring.length ? ` (${higherScoring.join(', ')} scored higher but did not pass)` : '';
  if (chosen.rank === 0) {
    return { colour: 'RED', reason: chosen.score < redScore ? `best score ${chosen.score} < ${redScore}` : `wrong language ${(chosen.wrongLanguage * 100).toFixed(0)}%`, ...detail };
  }
  const crit = `${chosen.criticalRows}/${chosen.rows} critical rows`;
  // How much evidence stands behind the colour: the winning family's cell count and how many families could
  // be assessed at all. A GREEN resting on 1 assessable cell must say so in its own reason, not only in a
  // side column that a reader may not open.
  const support = `${chosen.cells} cell(s), assessable ${speaking.length}/${stats.length} families`;
  if (chosen.rank === 3) {
    return { colour: 'GREEN', reason: `${chosen.family}: score ${chosen.score}, ${crit}, ${support}${note}`, ...detail };
  }
  return { colour: 'AMBER', reason: `${chosen.family}: score ${chosen.score}, ${crit}, ${support}${note}`, ...detail };
}

module.exports = {
  STATUSES, SEVERITIES, CODES, ABSENCE_CODES, RANK,
  DEFAULT_DETERMINISTIC_SEVERITY,
  normalizeText, observedScripts, expectedScripts, scriptGate, scriptGateCell,
  severityForIssue, parseAnswer, mergeRows, indexOf, colourFor, takeUnknownIssueTypes,
};
