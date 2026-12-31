import io

# 1) translation planning: an excluded language is skipped before claims, like the blocklist.
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\translate_all_cells.js'
s = io.open(p, encoding='utf-8').read()
anchor = "const blocklistLib = require('./lib/translation_blocklist');"
assert anchor in s
s = s.replace(anchor, anchor + "\nconst languageStatusLib = require('./lib/language_status');", 1)

old = """  let blocklist = null;"""
new = """  // A language marked non-working is excluded from runs by policy, not by a rule inference: the acceptance rule
  // decides what ships, and this file records that the language does not ship at all.
  const languageStatus = arg('ignore-language-status', null) ? null : languageStatusLib.load();
  let blocklist = null;"""
assert old in s
s = s.replace(old, new, 1)

old2 = """      if (blocklist.classify(cell.family, cell.tag, allowBlocked) !== 'blocked') continue;"""
new2 = """      if (languageStatus && languageStatusLib.isExcluded(languageStatus, cell.tag)) continue;
      if (blocklist.classify(cell.family, cell.tag, allowBlocked) !== 'blocked') continue;"""
assert old2 in s
s = s.replace(old2, new2, 1)
io.open(p, 'w', encoding='utf-8').write(s)

# 2) coverage gate: an excluded language is out of scope and must say so, not appear as a gap.
p2 = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\check_measurement_coverage.js'
s2 = io.open(p2, encoding='utf-8').read()
old3 = """const gaps = [];"""
new3 = """const languageStatus = require('./lib/language_status').load();
const gaps = [];
const outOfScope = [];"""
assert old3 in s2
s2 = s2.replace(old3, new3, 1)

old4 = """    const key = `${tag}|${family}`;
    gaps.push({ tag, family, declared: declared.get(key) || null });"""
new4 = """    const key = `${tag}|${family}`;
    // An excluded language is not a coverage gap: measuring it is what the policy forbids.
    if (languageStatus.excluded.has(tag)) { outOfScope.push(key); continue; }
    gaps.push({ tag, family, declared: declared.get(key) || null });"""
assert old4 in s2
s2 = s2.replace(old4, new4, 1)

old5 = """const undeclared = gaps.filter(g => !g.declared);"""
new5 = """for (const key of outOfScope) console.log(`  excluded ${key}: language marked non-working (eval/language_status.json)`);
const undeclared = gaps.filter(g => !g.declared);"""
assert old5 in s2
s2 = s2.replace(old5, new5, 1)
io.open(p2, 'w', encoding='utf-8').write(s2)

# 3) decision: refuse to decide a language that is not shipped, unless the caller says so explicitly.
p3 = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s3 = io.open(p3, encoding='utf-8').read()
old6 = """const RULE = arg('rule', 'ladder');"""
new6 = """// A language marked non-working is not decided on. Silently deciding it would let a future round promote a
// directive for a language the product excludes; --allow-excluded is the explicit escape hatch.
const LANGUAGE_STATUS = require('./lib/language_status').load();
const ALLOW_EXCLUDED = Boolean(arg('allow-excluded', null));

const RULE = arg('rule', 'ladder');"""
assert old6 in s3
s3 = s3.replace(old6, new6, 1)

old7 = """const plannedTags = [...new Set(Object.values(armsPack.arms).flatMap(per => Object.keys(per || {})))].sort();"""
new7 = """const plannedTags = [...new Set(Object.values(armsPack.arms).flatMap(per => Object.keys(per || {})))].sort();
if (!ALLOW_EXCLUDED) {
  const excluded = plannedTags.filter(t => require('./lib/language_status').isExcluded(LANGUAGE_STATUS, t));
  if (excluded.length) {
    fail(2, `${excluded.join(', ')} marked non-working in eval/language_status.json: not routed, not decided`
      + ` (${excluded.map(t => require('./lib/language_status').reasonFor(LANGUAGE_STATUS, t)).join('; ')})`
      + ' — pass --allow-excluded to decide anyway');
  }
}"""
assert old7 in s3
s3 = s3.replace(old7, new7, 1)
io.open(p3, 'w', encoding='utf-8').write(s3)
print('language status wired into planning, coverage and decisions')
