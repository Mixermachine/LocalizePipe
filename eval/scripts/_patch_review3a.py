import io

p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s = io.open(p, encoding='utf-8').read()


def rep(old, new, label):
    global s
    assert old in s, 'missing anchor: ' + label
    s = s.replace(old, new, 1)


# ---- B4 + M6: severity-aware ranks; an unranked code is the worst outcome, not a clean row.
rep("""function rowRanks(v) {
  const m = new Map();
  if (v.status === 'language_failure') return m;
  for (const row of v.rows || []) {
    if (row.v === 'language_failure') continue;
    let worst = 4;
    for (const c of row.codes || []) {
      const rank = c && c.code ? LADDER.byCode.get(c.code) : undefined;
      if (rank === undefined) continue;
      if (rank < worst) worst = rank;
    }
    m.set(Number(row.r), worst);
  }
  return m;
}""",
"""/**
 * Worst ladder rank per row, with the row's own severity folded in.
 *
 * Without severity a `critical` meaning row and a `major` meaning row both ranked 1, so the transfer §7c-bis declares
 * an improvement (critical -> major, same code) produced harmDrop = 0 and was refused. A code with no ladder rank was
 * skipped entirely, so replacing a ranked defect by an unranked one counted as an improvement.
 *
 * Ranking: critical = codeRank - 1 (clamped 0), major = codeRank, minor/ok = codeRank + 1 (clamped 4). An unranked
 * code is the worst outcome and is reported, never silently ignored.
 */
function rowRanks(v, unrankedOut) {
  const m = new Map();
  if (v.status === 'language_failure') return m;
  for (const row of v.rows || []) {
    if (row.v === 'language_failure') continue;
    let worst = 4;
    for (const c of row.codes || []) {
      const codeRank = c && c.code ? LADDER.byCode.get(c.code) : undefined;
      if (codeRank === undefined) {
        if (unrankedOut) unrankedOut.add(String((c && c.code) || 'unknown'));
        worst = 0;
        continue;
      }
      const severity = String(row.v || '');
      const adjusted = severity === 'critical' ? Math.max(0, codeRank - 1)
        : severity === 'major' ? codeRank
          : Math.min(4, codeRank + 1);
      if (adjusted < worst) worst = adjusted;
    }
    if (String(row.v) === 'critical' && !(row.codes || []).length) worst = 0;
    m.set(Number(row.r), worst);
  }
  return m;
}""",
    'severity-aware ranks')

# ---- M7: omitting --shipping must not bypass pre-registration.
rep("""  const planned = new Set(ROUND_PLAN.shipping || []);
  const invoked = new Set([...SHIPPING].flatMap(([tag, fams]) => [...fams].map(f => `${tag}:${f}`)));
  if (planned.size && invoked.size && [...invoked].some(x => !planned.has(x))) {
    fail(9, `--shipping names cells the round plan did not pre-register: ${[...invoked].filter(x => !planned.has(x)).join(', ')}`);
  }""",
"""  if (!Array.isArray(ROUND_PLAN.shipping) || !ROUND_PLAN.shipping.length) {
    fail(9, 'round plan carries no shipping cells: the decision would have no defined coverage');
  }
  const planned = new Set(ROUND_PLAN.shipping);
  const invoked = new Set([...SHIPPING].flatMap(([tag, fams]) => [...fams].map(f => `${tag}:${f}`)));
  if (!invoked.size) {
    fail(9, 'no --shipping given: every measured cell would be gated, including cells the plan did not pre-register');
  }
  const extra = [...invoked].filter(x => !planned.has(x));
  const dropped = [...planned].filter(x => !invoked.has(x));
  if (extra.length) fail(9, `--shipping names cells the round plan did not pre-register: ${extra.join(', ')}`);
  if (dropped.length) fail(9, `pre-registered cells were not gated by this invocation: ${dropped.join(', ')}`);""",
    'shipping must equal the plan')

# ---- M8: the candidate's word count for this family travels with the comparison.
rep("""  comparisons.push({
    arm, tag, family, targeted, axis, ladder,""",
"""  comparisons.push({
    arm, tag, family, targeted, axis, ladder,
    wordsForComparison: prov.words,""",
    'wordsForComparison')

# ---- M8b + M14: target words and acceptance must come from the gated families, not the whole selection.
rep("""  const families = SELECTION.map(f => list.find(x => x.family === f) || { family: f, accepted: false, invalid: 'missing comparison', gates: null });""",
"""  const families = SELECTION.map(f => list.find(x => x.family === f)
    || { family: f, accepted: false, invalid: 'missing comparison', gates: null });
  const gatedFamilies = families.filter(f => Boolean(SHIPPING.get(tag) && SHIPPING.get(tag).has(f.family)));""",
    'gated families per target')

rep("""  targets.push({
    arm, tag,
    accepted: families.every(f => f.accepted === true),""",
"""  targets.push({
    arm, tag,
    gatedFamilies: gatedFamilies.length,
    accepted: gatedFamilies.length > 0 && gatedFamilies.every(f => f.accepted === true),""",
    'target acceptance over gated families')

rep("""    words: (() => { const spec = armsPack.arms[arm] && armsPack.arms[arm][tag]; const t = spec ? String(spec.text || '') : ''; return t.trim() ? t.trim().split(/\\s+/).length : 0; })(),""",
"""    // A per-family text has no single word count; the maximum over gated families is what a reader wants, and the
    // per-cell number travels on the comparison itself.
    words: Math.max(0, ...gatedFamilies.map(f => Number((f.wordsForComparison !== undefined ? f.wordsForComparison : f.words) || 0))),""",
    'target words from family texts')

rep("""  acceptedTargets: targets.filter(t => t.families.length > 0 && t.families.every(f => f.accepted === true)).map(t => `${t.arm}/${t.tag}`),""",
"""  acceptedTargets: targets.filter(t => t.accepted === true).map(t => `${t.arm}/${t.tag}`),""",
    'acceptedTargets from target acceptance')

io.open(p, 'w', encoding='utf-8').write(s)
print('applied: severity ranks, shipping equality, per-family words, gated acceptance')
