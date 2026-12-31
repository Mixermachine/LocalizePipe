#!/usr/bin/env node
/**
 * Build (or verify) the translation blocklist from verdicts.
 *
 * The policy file `eval/translation_blocklist.json` is reviewed, not generated at runtime: this script produces a
 * candidate and refuses to treat its own output as authority. Run it without `--write` to see what would change; the
 * diff is the review.
 *
 * Why the evidence is counted the way it is (each rule came from a review that found the naive count wrong):
 *  - generations are deduplicated by `translation_sha256`, because staged and carried verdicts reuse one translation
 *    and counting verdict directories manufactured "17 failed runs" out of 7 real generations;
 *  - a generation qualifies only if the verdict is complete (`N = corpus`), `ok = 0`, `m = 0` and abstention
 *    `U / N <= 0.25`; otherwise the judge declined and that is not evidence about the model;
 *  - a pair is blocked only if at least four generations qualify **and** no generation ever produced `ok > 0`,
 *    because `ho` and `kg` meet the count and would otherwise be blocked on their worst profiles;
 *  - operational failures (host startup, VRAM, network, token-repeat abort) are recorded in the watch list and never
 *    contribute to a block.
 *
 * Usage: node eval/scripts/build_translation_blocklist.js [--write] [--threshold=4]
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
function arg(name, fallback = null) {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
}
const WRITE = process.argv.includes('--write');
const THRESHOLD = Number(arg('threshold', '4'));
const CORPUS = 44;
const UNCERTAIN_SHARE = 0.25;
const RUNS = path.join(ROOT, 'eval', 'runs');
const OUT = path.join(ROOT, 'eval', 'translation_blocklist.json');

const runs = fs.readdirSync(RUNS).filter(d => fs.existsSync(path.join(RUNS, d, 'verdicts_v3')));
const pairs = new Map();
for (const run of runs) {
  const base = path.join(RUNS, run, 'verdicts_v3');
  for (const family of fs.readdirSync(base)) {
    const dir = path.join(base, family);
    if (!fs.statSync(dir).isDirectory() || family.startsWith('_')) continue;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.json') || file.includes('.different-')) continue;
      const tag = file.replace(/\.json$/, '');
      let v; try { v = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')); } catch { continue; }
      if (!v.translation_sha256) continue;
      const key = `${family}|${tag}`;
      if (!pairs.has(key)) pairs.set(key, { family, tag, generations: new Map(), qualifying: new Map(), maxOk: 0 });
      const p = pairs.get(key);
      const i = v.index || {};
      const N = Number(i.N || 0), ok = Number(i.ok || 0), m = Number(i.m || 0), U = Number(i.U || 0);
      p.maxOk = Math.max(p.maxOk, ok);
      p.generations.set(v.translation_sha256, { run, ok, N });
      const simulated = Boolean(v.simulated);
      const dry = v.status === 'dry';
      if (!simulated && !dry && N === CORPUS && ok === 0 && m === 0 && (U / CORPUS) <= UNCERTAIN_SHARE) {
        p.qualifying.set(v.translation_sha256, {
          run,
          translationSha256: v.translation_sha256,
          instrumentSha256: v.instrument_sha256 || null,
          promptSha256: v.prompt_sha256 || null,
          promptVersion: v.prompt_version || null,
          N, ok, m, U,
        });
      }
    }
  }
}

const blocked = [], watch = [];
for (const p of pairs.values()) {
  const qualifying = p.qualifying.size;
  if (qualifying >= THRESHOLD && p.maxOk === 0) {
    blocked.push({
      family: p.family, tag: p.tag, decision: 'blocked',
      reason: 'no generation ever produced a usable row; every qualifying generation scored ok=0',
      qualifyingGenerations: qualifying,
      generationsEver: p.generations.size,
      maxOkEver: p.maxOk,
      evidence: [...p.qualifying.values()].sort((a, b) => a.run.localeCompare(b.run)),
    });
  } else if (qualifying >= THRESHOLD) {
    watch.push({
      family: p.family, tag: p.tag,
      reason: `meets the generation threshold but produced usable rows (max ok ${p.maxOk}) somewhere, so the failure is profile-specific`,
      qualifyingGenerations: qualifying,
      generationsEver: p.generations.size,
      maxOkEver: p.maxOk,
    });
  }
}
blocked.sort((a, b) => a.family.localeCompare(b.family) || a.tag.localeCompare(b.tag));

// Watch entries that are not a threshold artefact: a pair the judge declined on, and an operational failure. Both are
// handwritten because they are judgement calls, not counts.
const existing = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : null;
const manual = (existing?.watch || []).filter(w => /judge declined|operational/i.test(w.reason || ''));
for (const w of manual) if (!watch.some(x => x.family === w.family && x.tag === w.tag)) watch.push(w);
watch.sort((a, b) => a.family.localeCompare(b.family) || a.tag.localeCompare(b.tag));

const next = {
  ruleVersion: 'blocklist-v1',
  at: new Date().toISOString(),
  rule: {
    unit: '(model family, language tag)',
    qualifyingGeneration: `complete verdict, N=${CORPUS}, ok=0, m=0, abstention U/N <= ${UNCERTAIN_SHARE}, not dry or simulated`,
    threshold: `block when at least ${THRESHOLD} distinct qualifying generations exist AND no generation ever produced ok>0. Generations are counted by translation_sha256 across all runs, never by verdict-directory count: staged and carried verdicts reuse one translation.`,
    scope: 'translation scheduling only. A completed cell is always reused. Probing a blocked pair requires --allow-blocked=family:tag.',
    operationalExclusion: 'host startup, VRAM, network and token-repeat aborts are recorded in watch and never count toward a capability block',
  },
  blocked,
  watch,
};

if (!WRITE) {
  const before = existing ? JSON.stringify(existing.blocked, null, 2) : '[]';
  const after = JSON.stringify(blocked, null, 2);
  if (before === after) {
    console.log(`no change: ${blocked.length} blocked, ${watch.length} watch`);
  } else {
    console.log('candidate differs from the reviewed file:');
    console.log(`  blocked now ${blocked.length}: ${blocked.map(e => `${e.family}x${e.tag}(${e.qualifyingGenerations})`).join(', ')}`);
    console.log(`  blocked in file: ${(existing?.blocked || []).map(e => `${e.family}x${e.tag}(${e.qualifyingGenerations})`).join(', ') || 'none'}`);
  }
  process.exit(0);
}
fs.writeFileSync(OUT, JSON.stringify(next, null, 2) + '\n');
console.log(`wrote ${path.relative(ROOT, OUT)}: ${blocked.length} blocked, ${watch.length} watch`);
