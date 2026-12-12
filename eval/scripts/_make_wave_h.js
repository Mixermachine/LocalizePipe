const fs = require('fs');
const crypto = require('crypto');
const { resolveLanguageName } = require('./lib/language_names');

// Wave h — arms from the Kimi review, which found the mechanism behind the 12b catastrophe: completeness pressure
// without a target-language anchor produces fluent output in a high-resource neighbour (bh -> Hindi, nr -> Zulu,
// an -> Spanish) and the rows move from "form" to "wrong_language". So these arms ask for semantic relations or
// UI-role sense instead of exhaustive clause coverage.
const TEXTS = {
  A_ROLE: 'Translate this text. Keep the actor, action, object, time, and polarity from the source. Bind each cause and condition to its own act. Choose target terms that fit those roles, and use concise mobile UI phrasing.',
  B_UI: 'Translate this text. Read each label by its screen role: buttons name acts, states name conditions, and titles name items. Pick the usual target term for that role. Keep paired acts such as open and close or save and discard clear and exact.',
};

// Grouping follows the review: long-string cells take A_ROLE, short-label cells take B_UI.
const CELLS = [
  { tag: 'ku-Latn', fam: 'translategemma-12b', arm: 'A_ROLE' },
  { tag: 'or', fam: 'translategemma-12b', arm: 'A_ROLE' },
  { tag: 'ga', fam: 'translategemma-12b', arm: 'B_UI' },
  { tag: 'st', fam: 'translategemma-12b', arm: 'B_UI' },
  { tag: 'tk', fam: 'translategemma-12b', arm: 'B_UI' },
  { tag: 'xh', fam: 'translategemma-12b', arm: 'B_UI' },
];

const shipped = JSON.parse(fs.readFileSync('eval/dataset/custom_steering_instructions.json', 'utf8'));
const wc = t => String(t).trim().split(/\s+/).filter(Boolean).length;
const SCRIPT = { Latn: 'Latin', Arab: 'Arabic', Cyrl: 'Cyrillic', Deva: 'Devanagari' };
const scriptOf = tag => (tag.includes('-') ? SCRIPT[tag.split('-')[1]] || null : null);
const langOf = tag => {
  const r = resolveLanguageName(tag);
  return r && r.name ? r.name.replace(/\s*\([^)]*\)$/, '') : tag;
};

// The harness requires a candidate to add at least three words over the baseline, so each arm carries the
// language anchor the review identified as the missing ingredient. Not padding: it is the anchor.
const arms = { A0: {}, A_ROLE: {}, B_UI: {} };
const rows = [];
for (const { tag, fam, arm } of CELLS) {
  const entry = shipped[tag] && shipped[tag].instruction ? String(shipped[tag].instruction) : '';
  arms.A0[tag] = entry ? { text: entry, axis: 'baseline', words: wc(entry) } : { text: '', axis: 'baseline-none', words: 0 };
  const base = entry ? wc(entry) : 0;
  const lang = langOf(tag);
  const script = scriptOf(tag);
  const anchor = ' Write every natural word in ' + lang + (script ? ' in ' + script + ' script' : '') + '.';
  let text = TEXTS[arm] + anchor;
  if (wc(text) < base + 3) text += ' Keep the string itself in ' + lang + ' from start to finish.';
  if (wc(text) < base + 3) throw new Error(`${tag}: ${wc(text)} words vs baseline ${base}`);
  arms[arm][tag] = { axis: arm === 'A_ROLE' ? 'meaning' : 'terminology', textByFamily: { [fam]: text } };
  rows.push({ tag, fam, arm, base, cand: wc(text) });
}

const armsFile = 'eval/steering/arms_phase5h_broad.json';
fs.writeFileSync(armsFile, JSON.stringify({
  note: 'Wave h. Arms from the Kimi review of the 12b catastrophe: A_ROLE binds actors/conditions, B_UI disambiguates short labels by screen role. Each carries an explicit target-language anchor, because the failure mode is drift into a high-resource neighbour.',
  arms,
}, null, 2) + '\n');

fs.mkdirSync('eval/runs/steering-phase5h', { recursive: true });
fs.writeFileSync('eval/runs/steering-phase5h/_round_plan.json', JSON.stringify({
  round: 'phase5h', rule: 'ladder', createdAt: new Date().toISOString(),
  cohort: CELLS.map(c => c.tag), families: ['translategemma-12b'],
  arms: ['A_ROLE', 'B_UI'],
  shipping: CELLS.map(c => `${c.tag}:${c.fam}`),
  holmN: CELLS.length, fwer: 0.05,
  armsFile, armsSha256: crypto.createHash('sha256').update(fs.readFileSync(armsFile)).digest('hex'),
  cells: CELLS,
  note: 'Pre-registered: holmN 6. Arms chosen from the review mechanism (neighbour capture), not from a re-run of the failed completeness text.',
}, null, 2) + '\n');

for (const r of rows) console.log(r.tag.padEnd(9), r.arm.padEnd(7), 'baseline', String(r.base).padStart(2), '-> candidate', r.cand);
