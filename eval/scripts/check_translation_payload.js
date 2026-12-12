#!/usr/bin/env node
/**
 * check_translation_payload.js — show the bytes the model will receive, and prove they are the ones meant.
 *
 * The previous run could not answer the only question that mattered — did the system turn arrive? — because
 * nothing recorded what was sent. Rebuilding the prompt afterwards proves what the *code* produces, not what
 * the *run* sent, and the gap between those two is exactly where the `raw` bug lived.
 *
 * So this renders the prompt for representative cells, asserts its shape, and records every sha. It is
 * offline: no provider is contacted, and the report it writes is the artefact Phase 3's two live calls are
 * compared against.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const runState = require('./lib/run_state');
const { buildTranslationPrompt, PROMPT_VERSION } = require('./lib/translate_prompt');
const { resolveLanguageName } = require('./lib/language_names');

const ROOT = runState.ROOT;
const argv = process.argv.slice(2);
const arg = (n, d = null) => { const h = argv.find(a => a.startsWith(`--${n}=`)); return h ? h.split('=').slice(1).join('=') : d; };
const OUT = arg('out', path.join(ROOT, 'eval', 'reports', 'payload_check_v5.md'));
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

const ds = runState.loadDataset();
const corpus = runState.loadCorpus();
const rows = Array.isArray(corpus) ? corpus : (corpus.rows || []);

// Representative, chosen for the ways a payload can be wrong rather than at random.
const cases = [
  { tag: 'de', why: 'a language the dataset names properly, with a long directive' },
  { tag: 'ja', why: 'a language the dataset names only by tag' },
  { tag: 'bm-Latn', why: 'a script subtag: the name must keep the qualifier' },
  { tag: 'ar', why: 'right-to-left target with a guideline about ICU syntax' },
  { tag: 'ber-Latn', why: 'an ICU gap that needs the override table' },
];

const failures = [];
function check(ok, message) { if (!ok) failures.push(message); }

const prompts = [];
for (const c of cases) {
  const lang = ds.languages[c.tag] || {};
  const named = resolveLanguageName(c.tag, lang.displayName);
  for (const family of ['index-translate-35b', 'translategemma-12b']) {
    const modelId = family.startsWith('index') ? 'index-translate:35b' : 'translategemma:12b';
    // Four rows, not one, because each breaks a different part of a renderer: markup, a positional
    // placeholder, a mixed-script string, and plain prose.
    const pick = (pred) => rows.find(pred);
    const chosen = [
      pick(r => /<[a-z]/i.test(r.text)) || rows[0],                    // markup
      pick(r => /%\d*\$?[sd]/.test(r.text)) || rows[1 % rows.length],       // positional placeholder
      pick(r => /[Ѐ-ӿ؀-ۿ一-鿿]/.test(r.text)) || rows[2 % rows.length], // mixed script
      rows[3 % rows.length],                                          // plain
    ];
    const row = chosen[(prompts.length) % chosen.length];
    const prompt = buildTranslationPrompt({
      modelId, text: row.text, name: lang.displayName, tag: c.tag,
      directive: lang.suppliedDirective || '', context: row.context || '',
    });
    const isChatml = modelId.includes('index');
    const systemEnd = prompt.indexOf('<|im_end|>');
    const system = isChatml ? prompt.slice(0, systemEnd) : '';
    const userStart = isChatml ? prompt.indexOf('<|im_start|>user') : prompt.indexOf('<start_of_turn>user');
    const user = prompt.slice(userStart);
    const directive = String(lang.suppliedDirective || '').trim();

    check(prompt.startsWith(isChatml ? '<|im_start|>system\n' : '<start_of_turn>user\n'),
      `${family}/${c.tag}: the first turn is not the expected opening`);
    check(!/^\s*$/.test(named.name), `${family}/${c.tag}: the language name is empty`);
    check(named.name.toLowerCase() !== c.tag.toLowerCase(), `${family}/${c.tag}: the language is still named by its tag`);
    check(prompt.includes(`(${c.tag})`), `${family}/${c.tag}: the tag is missing from the prompt`);
    check(isChatml ? prompt.includes(`(${c.tag})`) && prompt.indexOf(named.name) < systemEnd : true,
      `${family}/${c.tag}: the language name is outside the system turn`);
    if (directive) {
      check(isChatml ? system.includes(directive) : user.includes(directive),
        `${family}/${c.tag}: the guidance is not in the turn it belongs to`);
    }
    // The failure v4 was written for: placement in the user turn gets continued into the answer.
    check(isChatml ? !user.includes('Placement (use it to choose the sense') : true,
      `${family}/${c.tag}: placement leaked into the user turn`);
    check(isChatml ? /<\|im_start\|>assistant\n<think>\n<\/think>\n$/.test(prompt) : prompt.endsWith('<start_of_turn>model\n'),
      `${family}/${c.tag}: the assistant prefix is missing or malformed`);

    prompts.push({
      family, tag: c.tag, why: c.why, modelId, language: named.name, languageSource: named.source,
      hasGuidance: Boolean(directive), directiveInSystem: isChatml ? system.includes(directive) : null,
      promptVersion: PROMPT_VERSION, promptSha256: sha(prompt), chars: prompt.length,
      text: prompt,
    });
  }
}

const pass = failures.length === 0;
const md = [];
md.push('# Translation payload check (v5: raw delivery, named language)');
md.push('');
md.push(`Generated ${new Date().toISOString()} · prompt version \`${PROMPT_VERSION}\` · ${prompts.length} rendered prompts`);
md.push('');
md.push(pass ? '**Result: all assertions passed.** These bytes are what `raw: true` will send.' : `**Result: ${failures.length} assertion(s) failed.**`);
if (!pass) { md.push(''); for (const f of failures) md.push(`- FAIL ${f}`); }
md.push('');
md.push('| family | tag | language (source) | guidance | sha256 | chars |');
md.push('|---|---|---|---|---|---|');
for (const p of prompts) {
  md.push(`| ${p.family} | ${p.tag} | ${p.language} (${p.languageSource}) | ${p.hasGuidance ? 'yes' : 'none'} | \`${p.promptSha256.slice(0, 16)}…\` | ${p.chars} |`);
}
md.push('');
for (const p of prompts.filter(x => x.family.startsWith('index'))) {
  md.push(`## ${p.family} · ${p.tag} — ${p.why}`);
  md.push('');
  md.push('```');
  md.push(p.text.replace(/<\|im_start\|>/g, '\n<|im_start|>').trim());
  md.push('```');
  md.push('');
}
md.push('## What this does not prove');
md.push('');
md.push('It proves what the builder produces and that its shape is right. It cannot prove the model received');
md.push('those bytes — only the run\'s stored `prompt_sha256` per row and the two live calls in Phase 3 can.');
md.push('');

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, md.join('\n'));
fs.writeFileSync(path.join(path.dirname(OUT), 'payload_check_v5.json'), JSON.stringify({
  generatedAt: new Date().toISOString(), promptVersion: PROMPT_VERSION, pass, failures,
  prompts: prompts.map(({ text, ...rest }) => rest),
}, null, 2));

console.log(`${prompts.length} prompts rendered · ${pass ? 'all assertions passed' : `${failures.length} FAILED`}`);
for (const f of failures) console.error(`FAIL ${f}`);
console.log(path.relative(process.cwd(), OUT));
if (!pass) process.exitCode = 1;
