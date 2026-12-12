import io

# ---- M9: a lint rejection must be keyed by (arm, tag, family), or a rejected per-family text never reaches the
# decision and reads as "clean".
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\lint_steering_arms.js'
s = io.open(p, encoding='utf-8').read()
old = """      if (problems.length) rejected.push({ armId, tag: label, words: w.length, reason: problems.join('; ') });"""
new = """      // Record the family as its own field. Folding it into the tag string made the decision lookup
      // `arm|tag` miss `arm|tag (family)`, so a rejected per-family text still passed gate 7.
      if (problems.length) rejected.push({ armId, tag, family: texts.length > 1 ? each.label : null, labels: label, words: w.length, reason: problems.join('; ') });"""
assert old in s, 'lint reject anchor'
s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8').write(s)

p2 = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\decide_steering_arms.js'
s2 = io.open(p2, encoding='utf-8').read()
old2 = """  const lintOk = lintCovers && !lintRejected.has(`${arm}|${tag}`);"""
new2 = """  // Key on family as well: a per-family text can be rejected while the flat one passes.
  const lintOk = lintCovers && !lintRejected.has(`${arm}|${tag}`) && !lintRejected.has(`${arm}|${tag}|${family}`);"""
assert old2 in s2, 'lint lookup anchor'
s2 = s2.replace(old2, new2, 1)
io.open(p2, 'w', encoding='utf-8').write(s2)

# ---- B1: a missing lint record must be an error, not a silent "measured, no win".
old3 = """const lintCovers = Boolean(lintPack && lintPack.file"""
new3 = """if (!fs.existsSync(LINT_RECORD)) {
  fail(2, `no lint record at ${path.relative(ROOT, LINT_RECORD)}: run lint_steering_arms.js --write-record first`
    + ' (a missing record used to read as linterClean=false, which refuses every cell silently)');
}
const lintCovers = Boolean(lintPack && lintPack.file"""
assert old3 in s2, 'lint record presence anchor'
s2 = s2.replace(old3, new3, 1)
io.open(p2, 'w', encoding='utf-8').write(s2)
print('lint keyed per family; missing record fails fast')
