import io, sys

p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s = io.open(p, encoding='utf-8').read()

def repl(old, new, label):
    global s
    assert old in s, 'missing anchor: ' + label
    s = s.replace(old, new, 1)

repl(
    "const RULE = arg('rule', 'ladder');",
    """const RULE = arg('rule', 'ladder');
// Rules are whitelisted. An unknown value used to fall through to the legacy significance branch, which meant a
// caller could ask for a rule the script does not implement and be silently decided by a different one.
if (!['ladder', 'legacy', 'clear'].includes(RULE)) fail(2, `unknown --rule=${RULE} (expected ladder, legacy or clear)`);
// The clear rule needs a second independent judgement of the candidate and a set of guard tags.
const CONFIRM_ARMS = String(arg('confirm', '') || '').split(',').map(x => x.trim()).filter(Boolean);
const GUARD_TAGS = new Set(String(arg('guard', '') || '').split(',').map(x => x.trim()).filter(Boolean));""",
    'rule whitelist')

repl(
    "function rowOutcomes(v) {",
    """/** Raw per-row verdict strings, which the clear rule needs (major and minor differ; a bit does not say that). */
function rowVerdicts(v) {
  const m = new Map();
  for (const row of v.rows || []) m.set(Number(row.r), String(row.v || 'uncertain'));
  return m;
}

/** Deterministic findings as `row:type` keys, because the judge cannot be asked about plumbing. */
function detSet(v) {
  const out = new Set();
  for (const f of v.deterministic_findings || []) {
    for (const issue of f.issues || []) out.add(`${f.row}:${issue.type}`);
    if (!(f.issues || []).length) out.add(`${f.row}:unspecified`);
  }
  return out;
}

function rowOutcomes(v) {""",
    'row helpers')

CLEAR_BLOCK = """// ------------------------------------------------------------------ clear rule (near-ceiling cells)
// A near-ceiling cell has no power for a significance test: 1-6 criticals in 44 rows. The clear rule asserts
// something weaker and checkable instead - every defect that is stable under re-judging is gone, and nothing
// else got worse. It is evaluated row by row against the A0/A0r2 pair, never against a p-value.
if (RULE === 'clear') {
  const keyOf = (tag, family) => `${family}|${tag}`;
  for (const r of comparisons) {
    const key = keyOf(r.tag, r.family);
    const base = trees[BASELINE].get(key), rep = trees[BASELINE_REPLICATE].get(key);
    const cand = trees[r.arm].get(key);
    const confirmTree = CONFIRM_ARMS.length ? trees[`${r.arm}r2`] : null;
    const confirmCell = confirmTree ? confirmTree.get(key) : null;
    const detail = { rule: 'clear', clauses: {}, cleared: [], newCritical: [], newMajor: [], newDeterministic: [], note: null };

    if (!base || !rep || !cand) {
      detail.note = `missing cell (${!base ? 'A0' : !rep ? 'A0r2' : 'candidate'})`;
      r.clear = detail; r.accepted = false; r.clearOk = false; r.pAdj = null;
      continue;
    }
    const vb = rowVerdicts(base.v), vr = rowVerdicts(rep.v), vc = rowVerdicts(cand.v);
    const sb = cellStats(base.v), sc = cellStats(cand.v);

    // 1. A defect that flips under identical bytes is judge noise; only the stable criticals are claimed.
    const stable = [...vb.entries()].filter(([row, val]) => val === 'critical' && vr.get(row) === 'critical').map(([row]) => row);
    const cleared = stable.filter(row => vc.get(row) === 'ok');
    const notCleared = stable.filter(row => vc.get(row) !== 'ok');
    detail.stableCriticals = stable;
    detail.cleared = cleared;
    detail.notCleared = notCleared;
    detail.clauses.clearedToOk = stable.length > 0 && notCleared.length === 0;

    // 2. No critical outside the stable set.
    const candCrit = [...vc.entries()].filter(([, val]) => val === 'critical').map(([row]) => row);
    detail.newCritical = candCrit.filter(row => !stable.includes(row));
    detail.clauses.noNewCritical = detail.newCritical.length === 0;

    // 3. A row that was ok or minor in BOTH baselines may not become major.
    detail.newMajor = [...vc.entries()].filter(([row, val]) => val === 'major'
      && ['ok', 'minor'].includes(String(vb.get(row)))
      && ['ok', 'minor'].includes(String(vr.get(row)))).map(([row]) => row);
    detail.clauses.noNewMajor = detail.newMajor.length === 0;

    // 4. No loss anywhere the user can see it.
    detail.okBase = sb.ok; detail.okCand = sc.ok;
    detail.uBase = sb.U; detail.uCand = sc.U;
    detail.scoreBase = sb.score; detail.scoreCand = sc.score;
    detail.clauses.okNotDown = sc.ok >= sb.ok;
    detail.clauses.abstentionNotUp = sc.U <= sb.U;
    detail.clauses.scoreNotDown = Number(sc.score) >= Number(sb.score);

    // 5. Deterministic plumbing must not get worse, and is not the judge's opinion.
    const detB = detSet(base.v), detC = detSet(cand.v);
    detail.newDeterministic = [...detC].filter(x => !detB.has(x));
    detail.clauses.noNewDeterministic = detail.newDeterministic.length === 0;

    // 6. Confirmation: cleared rows must be ok in a second, independent judgement of the same bytes.
    if (confirmCell) {
      const vk = rowVerdicts(confirmCell.v);
      detail.confirmed = cleared.filter(row => vk.get(row) === 'ok');
      detail.clauses.confirmed = cleared.length > 0 && detail.confirmed.length === cleared.length;
      detail.confirmation = 'judged';
    } else {
      detail.clauses.confirmed = false;
      detail.confirmation = CONFIRM_ARMS.length ? 'arm not staged' : 'pending: pass --confirm=<arm>';
    }

    detail.evaluable = !(sb.unRanged > 0 || sc.unRanged > 0);
    detail.floorMeasured = !!(selfFlip[r.family] && selfFlip[r.family].floorMeasured === true);
    detail.clauses.admissible = detail.evaluable && detail.floorMeasured;
    detail.gate7 = r.gates ? Object.values(r.gate7 || {}).every(Boolean) : true;
    detail.clauses.gate7 = detail.gate7;

    r.clear = detail;
    r.pAdj = null;
    r.accepted = Object.values(detail.clauses).every(Boolean) && !r.diagnostic;
    r.clearOk = r.accepted;
    detail.guard = GUARD_TAGS.has(r.tag);
  }

  const shipped = comparisons.filter(r => r.clear && !r.diagnostic);
  console.log(`clear rule: ${shipped.filter(r => r.accepted).length}/${shipped.length} shipping comparisons pass`);
  for (const r of comparisons) {
    if (!r.clear) continue;
    const ok = r.accepted ? 'PASS' : 'fail';
    console.log(`  ${ok} ${r.diagnostic ? '(diag) ' : ''}${r.arm}/${r.tag}/${r.family}:`
      + ` cleared ${r.clear.cleared.length}/${(r.clear.stableCriticals || []).length}`
      + ` ok ${r.clear.okBase}->${r.clear.okCand} U ${r.clear.uBase}->${r.clear.uCand}`
      + (r.clear.notCleared && r.clear.notCleared.length ? ` notCleared=${r.clear.notCleared.join(',')}` : '')
      + (r.clear.newCritical && r.clear.newCritical.length ? ` newCritical=${r.clear.newCritical.join(',')}` : '')
      + (r.clear.newMajor && r.clear.newMajor.length ? ` newMajor=${r.clear.newMajor.join(',')}` : '')
      + (r.clear.newDeterministic && r.clear.newDeterministic.length ? ` newDet=${r.clear.newDeterministic.join(',')}` : '')
      + ` confirmation=${r.clear.confirmation}`);
  }
  const guardFailures = comparisons.filter(r => r.clear && r.clear.guard && !r.clearOk);
  if (guardFailures.length) {
    for (const r of guardFailures) console.error(`refusing: guard ${r.tag}/${r.family} regressed under ${r.arm}`);
    console.error(`${guardFailures.length} guard failures: the round is refused regardless of the target tag`);
    process.exit(6);
  }
}

// Holm over the PLANNED family: invalid tests enter with p = 1 so they cannot reduce the correction."""

repl("// Holm over the PLANNED family: invalid tests enter with p = 1 so they cannot reduce the correction.",
     CLEAR_BLOCK, 'clear block')

repl("const padding = Math.max(0, holmN - ps.length);",
     """const padding = Math.max(0, holmN - ps.length);
if (RULE === 'clear') {
  // The clear rule has no p-value to correct, and inventing one from 1-6 discordant rows is the error it exists to
  // avoid. Holm is skipped and pAdj stays null, so no reader can mistake it for a test result.
  for (const r of comparisons) { r.holmN = null; r.pAdj = null; }
  ps.length = 0;
}""",
     'skip holm')

io.open(p, 'w', encoding='utf-8').write(s)
print('clear rule added')
