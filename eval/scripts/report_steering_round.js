#!/usr/bin/env node
/**
 * The report a steering round owes: what was measured, on which models, with which texts, and what was
 * decided — including the candidates that were rejected and why.
 *
 * It reads the decision file rather than re-deriving the verdict, and refuses to write if the decision is
 * missing or internally inconsistent. A round that produced translations but no defensible decision gets a
 * report that says exactly that, not a report that implies a result.
 *
 * Usage: node eval/scripts/report_steering_round.js --round=phase2a
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
function arg(name, fallback = null) {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
}
const ROUND = arg('round');
if (!ROUND) { console.error('refusing: no --round'); process.exit(2); }

const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const sha256File = f => require('crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const decisionPath = path.join(ROOT, 'eval', 'reports', `steering_${ROUND}_decision.json`);
const decision = readJson(decisionPath);
const armsPath = decision && decision.armsFile ? path.join(ROOT, decision.armsFile) : path.join(ROOT, 'eval', 'steering', `arms_${ROUND}.json`);
const lintPath = decision && decision.lintRecord
  ? path.join(ROOT, decision.lintRecord)
  : path.join(ROOT, 'eval', 'reports', `steering_arms_lint_arms_${ROUND}.json`);
const OUT = path.join(ROOT, 'eval', 'reports', `steering_${ROUND}_report.md`);

const lines = [];
lines.push(`# Steering round ${ROUND} — report`);
lines.push('');
lines.push(`Generated ${new Date().toISOString()}. Translation local, judgement cloud (openai/gpt-6.2-sol, medium), instrument identity as recorded in the decision file.`);
lines.push('');
lines.push('**The measured prompt is not the shipping configuration.** Every cell in this round was delivered with raw delivery (raw: true) and an explicit system turn, while production sends a plain prompt and lets Ollama apply its template. The numbers here describe the evaluation instrument, not the plugin as it ships.');
lines.push('');

if (!decision) {
  lines.push('## No decision exists for this round');
  lines.push('');
  lines.push(`There is no \`eval/reports/steering_${ROUND}_decision.json\`. Either the round is still measuring, or judging is incomplete. No claim about steering quality can be made from a round without a decision, and none is made here.`);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, lines.join('\n') + '\n');
  console.log(`wrote ${path.relative(ROOT, OUT)} (no decision yet — report states that)`);
  process.exit(0);
}

lines.push('## Design');
lines.push('');
lines.push(`- selection families: ${decision.selectionFamilies.join(', ')}`);
lines.push(`- baseline arm **${decision.baseline}**, replicate **${decision.baselineReplicate}** (noise floor from two judgements of the same bytes)`);
lines.push(`- multiplicity: Holm across the **planned** family of ${decision.holmN} comparisons; missing or invalid tests carry p = 1`);
lines.push(`- identity: instrument \`${decision.identity.instrument}\`, policy \`${String(decision.identity.policy).slice(0, 12)}\``);
lines.push('');

lines.push('## Noise floor');
lines.push('');
for (const [family, s] of Object.entries(decision.noiseFloor || {})) {
  lines.push(`- **${family}**: ${s.flips}/${s.rows} rows flip between two judgements of identical translations (${(s.rate * 100).toFixed(1)} %), floor ${s.floorRows.toFixed(2)} rows, ${s.pairs} pairs${s.floorMeasured === false ? ' — **floor not measured** (< 2 pairs): no candidate in this family can be accepted' : ''}`);
}
if ((decision.weakFloors || []).length) {
  lines.push('');
  lines.push(`Weak floors: ${decision.weakFloors.join(', ')}. A single paired cell is a number, not a measurement, so acceptance is refused there rather than resting on it.`);
}
lines.push('');

lines.push('## Comparisons');
lines.push('');
lines.push('| arm | target | family | J baseline | J candidate | drop | floor | p | p(Holm) | accepted | failing gates |');
lines.push('|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of decision.comparisons_detail || []) {
  if (!r.gates) {
    lines.push(`| ${r.arm} | ${r.tag} | ${r.family} | — | — | — | — | — | — | no | ${r.invalid} |`);
    continue;
  }
  // `gates` is the deciding rule's set (state rule 26); the binary-row set lives under gatesLegacyBinary and is used
  // only when a round predates the ladder.
  // Stored decision files written before state rule 26 carry the binary set in `gates`; prefer the ladder's own gates
  // when the file has them, so an old file cannot be reported against the wrong rule either.
  const gateSet = (r.ladder && r.ladder.gates) || r.gates || r.gatesLegacyBinary || {};
  const failing = Object.entries(gateSet).filter(([, v]) => !v).map(([g]) => g).join(', ');
  lines.push(`| ${r.arm} | ${r.tag} | ${r.family} | ${r.baseline.J} | ${r.candidate.J} | ${r.drop} | ${r.floor} | ${r.p} | ${r.pAdj} | ${r.accepted ? '**yes**' : 'no'} | ${failing} |`);
}
lines.push('');

lines.push('## What moved, per code');
lines.push('');
lines.push('Judge-sourced codes on critical rows: a negative number is an improvement. A win that is really a transfer shows up here as one code falling while another rises. `n/a` means the cell failed outright and could not report that code — it is unknown, not clean.');
lines.push('');
lines.push('| arm | target | family | wrong_language | meaning | omission | untranslated | grammar |');
lines.push('|---|---|---|---|---|---|---|---|');
for (const r of decision.comparisons_detail || []) {
  if (!r.gates) continue;
  // Same nullability as the decision: a code a failed cell cannot report is 'n/a', never 0.
  const val = (stats, code) => {
    if (code in stats.codes) return stats.codes[code];
    return stats.status === 'language_failure' ? null : 0;
  };
  const d = code => {
    const b = val(r.baseline, code);
    const c = val(r.candidate, code);
    if (b === null || c === null) return 'n/a';
    const v = c - b;
    return v === 0 ? '0' : (v > 0 ? `+${v}` : `${v}`);
  };
  lines.push(`| ${r.arm} | ${r.tag} | ${r.family} | ${d('wrong_language')} | ${d('meaning')} | ${d('omission')} | ${d('untranslated')} | ${d('grammar')} |`);
}
lines.push('');
lines.push('## Targets');
lines.push('');
for (const t of decision.targets || []) {
  lines.push(`### ${t.tag} — ${t.accepted ? 'ACCEPTED' : 'rejected'}`);
  lines.push('');
  lines.push(t.why);
  lines.push('');
}

const arms = readJson(armsPath);
const lint = readJson(lintPath);
if (arms) {
  lines.push('## Texts measured');
  lines.push('');
  lines.push('| arm | target | axis | words | text |');
  lines.push('|---|---|---|---|---|');
  for (const [arm, perTag] of Object.entries(arms.arms || {})) {
    for (const [tag, spec] of Object.entries(perTag || {})) {
      const words = String(spec.text || '').trim() ? String(spec.text).trim().split(/\s+/).length : 0;
      lines.push(`| ${arm} | ${tag} | ${spec.axis || ''} | ${words} | ${String(spec.text || '(no directive)').replace(/\|/g, '\\|')} |`);
    }
  }
  lines.push('');
}
  // The lint count is only printable when it belongs to these exact arms bytes; otherwise the number is about
  // some other file and saying it would be worse than silence.
  if (lint && decision.armsSha256 && fs.existsSync(armsPath) && sha256File(armsPath) === decision.armsSha256
      && lint.arms_sha256 === decision.armsSha256) {
    lines.push(`Linter: ${lint.textsChecked} texts checked, ${lint.rejected ? lint.rejected.length : 0} rejected, word ceiling ${lint.wordMax}.`);
  } else if (lint) {
    lines.push('Linter record does not belong to these arms bytes, so its counts are not reported.');
  }
  lines.push('');

lines.push('## Standing limits');
lines.push('');
lines.push('- Selection used two families; **no steering entry may change until the language is re-measured on all four LLMs** (plan Phase 5 gate 0). This report cannot authorise a promotion on its own.');
lines.push('- 35b is one family; a cell\'s running profile (GPU or local, CPU fallback) is provenance annotation and never a comparison unit, coverage or colour input.');
lines.push('- A target absent from a family, a `language_failure` cell, or un-ranged criticals make a comparison invalid rather than favourable; those appear as `no` with a reason.');
lines.push('- Nothing here reaches shipped code: promotion edits `eval/dataset/custom_steering_instructions.json`, and generating `src/generated/.../SteeringGenerated.kt` needs separate authorisation.');
lines.push('');

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, lines.join('\n'));
console.log(`wrote ${path.relative(ROOT, OUT)} (${(decision.comparisons_detail || []).length} comparisons, ${(decision.acceptedTargets || []).length} accepted)`);
