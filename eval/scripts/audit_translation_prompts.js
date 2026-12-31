#!/usr/bin/env node
/**
 * audit_translation_prompts.js — did the run that produced these translations actually receive the
 * system message and the per-language guidance it claims?
 *
 * The translations cannot be checked directly: the prompt was never stored, only the *identity* of the
 * builder that made it (`promptBuilderSha256`) and of the guidance that was injected (`directiveSha256`).
 * So this audit compares those recorded identities against the current builder and the dataset, and then
 * rebuilds the prompt for a sample string per language to show what the model was actually told.
 *
 * Two different findings are possible and must not be confused:
 *   - the recorded identity does not match the dataset  -> the run used different guidance than it recorded
 *   - the recorded identity does not match the builder  -> the prompt code changed after the run, so the
 *     text on disk is not what the file would produce today. The run is still auditable, but only against
 *     the builder that was recorded.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const runState = require('./lib/run_state');
const { buildTranslationPrompt, PROMPT_VERSION } = require('./lib/translate_prompt');

const ROOT = runState.ROOT;
const argv = process.argv.slice(2);
const arg = (n, d = null) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };
const RUN = arg('run', 'regen-2026-12-01');
const META_DIR = path.join(ROOT, 'eval', 'runs', RUN, 'meta');
const OUT = arg('out', path.join(ROOT, 'eval', 'reports', `translation_prompt_audit_${RUN}.json`));

const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const shaFile = (p) => { try { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); } catch { return null; } };

const BUILDER = path.join(ROOT, 'eval', 'scripts', 'lib', 'translate_prompt.js');
const builderNow = shaFile(BUILDER);
const ds = runState.loadDataset();

const result = {
  run: RUN,
  promptVersionExpected: PROMPT_VERSION,
  builderShaNow: builderNow,
  families: {},
  totals: { cells: 0, versionOk: 0, versionBad: 0, builderSame: 0, builderOther: 0, directiveOk: 0, directiveBad: 0, directiveAbsentExpected: 0, languageOk: 0, languageBad: 0 },
  mismatches: [],
  promptShape: {},
};

for (const family of fs.readdirSync(META_DIR)) {
  const dir = path.join(META_DIR, family);
  if (!fs.statSync(dir).isDirectory()) continue;
  const fam = result.families[family] = { cells: 0, versionBad: [], builderOther: [], directiveBad: [], languageBad: [] };
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    const tag = file.slice(0, -5);
    const m = runState.readJson(path.join(dir, file));
    if (!m) continue;
    fam.cells += 1;
    result.totals.cells += 1;

    const lang = ds.languages[tag] || {};
    const expectedDirective = String(lang.suppliedDirective || '').trim();
    const expectedDirectiveSha = expectedDirective ? sha(expectedDirective) : null;

    // Runs older than the raw-delivery fix have no `delivery` field: that absence is the finding.
    if (m.delivery !== 'raw') {
      result.totals.deliveryNotRaw = (result.totals.deliveryNotRaw || 0) + 1;
    }
    if (m.promptVersion === PROMPT_VERSION) result.totals.versionOk += 1;
    else { result.totals.versionBad += 1; fam.versionBad.push(`${tag}:${m.promptVersion}`); }

    if (m.promptBuilderSha256 === builderNow) result.totals.builderSame += 1;
    else { result.totals.builderOther += 1; fam.builderOther.push(tag); }

    // The guidance is compared by sha *and* by text, because a run could record the right hash next to
    // the wrong sentence, and the hash is the thing a reader trusts.
    // The runner records the guidance's sha and word count, never its text: the sentence is steering
    // input and is not copied into every meta file. So the hash is the evidence, and the text is only
    // compared when a meta file happens to carry it.
    const recordedDirective = String(m.directive || '').trim();
    if (!expectedDirective) {
      if (m.directiveSha256) { result.totals.directiveBad += 1; fam.directiveBad.push(`${tag}:unexpected-guidance`); }
      else result.totals.directiveAbsentExpected += 1;
    } else if (m.directiveSha256 === expectedDirectiveSha) {
      result.totals.directiveOk += 1;
      if (recordedDirective && recordedDirective !== expectedDirective) {
        result.totals.directiveTextDiffers = (result.totals.directiveTextDiffers || 0) + 1;
        fam.directiveBad.push(`${tag}:text-differs-from-its-own-hash`);
      }
      const wordsNow = expectedDirective.split(/\s+/).filter(Boolean).length;
      if (Number.isFinite(m.directiveWords) && m.directiveWords !== wordsNow) {
        result.totals.directiveWordsDiffer = (result.totals.directiveWordsDiffer || 0) + 1;
        fam.directiveBad.push(`${tag}:word-count ${m.directiveWords} vs ${wordsNow}`);
      }
    } else {
      result.totals.directiveBad += 1;
      fam.directiveBad.push(`${tag}:guidance-differs`);
    }
    // `context: 'sent'` is the fix for the bug v4 was written for: context was collected and never sent.
    if (m.context && m.context !== 'sent') {
      result.totals.contextNotSent = (result.totals.contextNotSent || 0) + 1;
      fam.directiveBad.push(`${tag}:context-${m.context}`);
    }

    // The runner now records the *resolved* name, so comparing against `displayName` would report a
    // mismatch on exactly the languages the resolver was written for.
    const expectedName = require('./lib/language_names').resolveLanguageName(tag, lang.displayName).name;
    if (m.language && expectedName && m.language !== expectedName) {
      result.totals.languageBad += 1;
      fam.languageBad.push(`${tag}:${m.language}`);
    } else if (m.language) {
      result.totals.languageOk += 1;
    }

    for (const bucket of ['versionBad', 'directiveBad', 'languageBad']) {
      if (fam[bucket].length) result.mismatches.push({ family, bucket, tag });
    }
  }
}

// ---------------------------------------------------------------- what the prompt looked like
// Per *family*, not per language: the template is a property of the model, and the earlier version of this
// section iterated languages while calling them families, so it reported 230 shapes and zero samples.
const TRANS_DIR = path.join(ROOT, 'eval', 'runs', RUN, 'translations');
const families = fs.existsSync(TRANS_DIR) ? fs.readdirSync(TRANS_DIR).filter(f => fs.statSync(path.join(TRANS_DIR, f)).isDirectory()) : [];
const sampleLanguage = 'de';
const sampleLang = ds.languages[sampleLanguage] || {};
const samples = {};
for (const family of families) {
  const trans = runState.readJson(path.join(TRANS_DIR, family, `${sampleLanguage}.json`));
  if (!Array.isArray(trans) || !trans.length) continue;
  const first = trans[0];
  const prompt = buildTranslationPrompt({
    modelId: family, text: first.source_text, name: sampleLang.displayName, tag: sampleLanguage,
    directive: sampleLang.suppliedDirective || '', context: first.context || '',
  });
  const isChatml = prompt.includes('<|im_start|>system');
  const directive = String(sampleLang.suppliedDirective || '').trim();
  const systemPart = isChatml ? prompt.slice(0, prompt.indexOf('<|im_end|>')) : prompt.slice(0, prompt.indexOf('<end_of_turn>'));
  samples[family] = {
    template: isChatml ? 'chatml-system-turn' : 'single-user-turn',
    namesLanguage: prompt.includes(`(${sampleLanguage})`),
    carriesGuidance: directive ? prompt.includes(directive) : null,
    guidanceInsideSystem: directive && isChatml ? systemPart.includes(directive) : null,
    chars: prompt.length,
  };
}
result.promptShape = samples;

const report = {
  generatedAt: new Date().toISOString(),
  ...result,
  samples,
  verdict: (() => {
    const t = result.totals;
if (t.directiveTextDiffers || t.directiveWordsDiffer || t.contextNotSent) {
  console.log(`  ! text ${t.directiveTextDiffers || 0}, word-count ${t.directiveWordsDiffer || 0}, context ${t.contextNotSent || 0}`);
}
    // Delivery first: it decides whether the other findings even describe what the model saw.
    if (t.deliveryNotRaw) return `the run did not deliver the prompt as raw bytes (${t.deliveryNotRaw}/${t.cells} cells), so Ollama re-templated the assembled turns`;
    if (t.versionBad) return 'the run did not use the expected prompt version';
    if (t.directiveBad) return 'the recorded guidance does not match the dataset';
    if (t.builderOther && t.builderOther !== t.cells) return 'part of the run predates the current prompt builder';
    if (t.builderOther) return 'the whole run was produced by a different builder than the one on disk';
    return 'recorded identities match the dataset and the current builder';
  })(),
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));

const t = result.totals;
console.log(`run ${RUN}: ${t.cells} cells across ${Object.keys(result.families).length} families`);
console.log(`  promptVersion ${PROMPT_VERSION}: ok ${t.versionOk}, other ${t.versionBad}`);
console.log(`  raw delivery: ${t.cells - (t.deliveryNotRaw || 0)}/${t.cells}${t.deliveryNotRaw ? `  (${t.deliveryNotRaw} re-templated by Ollama)` : ''}`);
console.log(`  builder sha ${String(builderNow).slice(0, 12)}: same ${t.builderSame}, other ${t.builderOther}`);
console.log(`  guidance: matching ${t.directiveOk}, absent-as-expected ${t.directiveAbsentExpected}, mismatched ${t.directiveBad}`);
console.log(`  language name recorded: ok ${t.languageOk}, wrong ${t.languageBad}`);
console.log(`  verdict: ${report.verdict}`);
console.log(`  ${path.relative(process.cwd(), OUT)}`);
if (t.directiveBad || t.languageBad || t.versionBad) {
  for (const m of result.mismatches.slice(0, 10)) console.log(`  ! ${m.family} ${m.bucket} ${m.tag}`);
  process.exitCode = 1;
}
