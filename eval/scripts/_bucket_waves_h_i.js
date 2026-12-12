const fs = require('fs');
const p = 'eval/steering/closed_cells_9b_12b.json';
const j = JSON.parse(fs.readFileSync(p, 'utf8'));
const evH = 'eval/reports/steering_phase5h_decision_phase5h.json';
const evI = 'eval/reports/steering_phase5i_decision_phase5i.json';
const add = (k, r, e) => { j.closed[k] = { reason: r, evidence: e }; };

add('ku-Latn|translategemma-12b', 'A_ROLE (actor/condition binding) made it worse: harm 1566 -> 1845, every gate broken.', evH);
add('or|translategemma-12b', 'A_ROLE dropped 217 against a 127 floor but broke dominance and the dual bound: compensation, not improvement.', evH);
add('ga|translategemma-12b', 'B_UI (screen-role sense) flat: harm 1653 -> 1659.', evH);
add('st|translategemma-12b', 'B_UI worse: harm 1888 -> 1924.', evH);
add('tk|translategemma-12b', 'B_UI worse: harm 1379 -> 1636, abstention up.', evH);
add('xh|translategemma-12b', 'B_UI below floor: drop 84 against a 127 floor.', evH);

add('lu|index-translate-9b', 'A_ANCHOR collapsed the cell: the candidate went to language_failure (36 critical) against a scored baseline. A bare language anchor does not hold 9b on this language.', evI);
add('sc|index-translate-9b', 'A_ANCHOR collapsed the cell: candidate language_failure (36 critical). The baseline is also unstable at that same boundary - its replicate judgement flipped to language_failure with 36 wrong-language rows - so this cell is a judge-stability warning as well as an arm failure.', evI);
add('tw|index-translate-9b', 'A_ANCHOR collapsed the cell: candidate language_failure (37 critical).', evI);
add('za|index-translate-9b', 'A_ANCHOR collapsed the cell: candidate language_failure (36 critical); the baseline replicate flipped the same way, so the cell sits on the language boundary.', evI);
add('lu|translategemma-12b', 'A_ANCHOR flat to slightly worse on 12b: harm 2771 -> 2806, and the 12b noise floor was unmeasurable in this round.', evI);

j.unmeasured['na|index-translate-9b'] = {
  cell: 'na|index-translate-9b',
  reason: 'baseline judged language_failure',
  detail: 'The A0 baseline came back language_failure (36 critical, 0 usable rows) while its candidate scored, so no row-paired comparison exists. The cell cannot be read either way in this round.',
  arm: 'A_ANCHOR',
  round: 'phase5i',
  recordedAt: new Date().toISOString(),
  resume: 're-judge the A0 baseline for na/9b, then re-decide phase5i',
};

j.reviewNotes = j.reviewNotes || {};
j.reviewNotes.anchorArm = 'A bare target-language anchor (A_ANCHOR) does not hold index-translate-9b: on four of five 9b cells the candidate collapsed into language_failure while the baseline was scored. The accepted an/9b text is therefore not "the language anchor" - it carries orthography and format clauses, and it was measured on a cell that was already near-total wrong-language. Any future 9b arm must be measured as a whole text, never as an anchor alone.';

fs.writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
console.log('closed', Object.keys(j.closed).length, 'open', Object.keys(j.kept_open).length, 'unmeasured', Object.keys(j.unmeasured).length);
