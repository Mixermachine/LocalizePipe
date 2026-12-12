import io

# 1) seeder: the regen meta spells its fields camelCase; normalise both spellings, never invent a value.
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\seed_round_from_translations.js'
s = io.open(p, encoding='utf-8').read()

old = """function sourceMeta(from, family, tag) {
  const p = path.join(ROOT, 'eval', 'runs', from, 'meta', family, `${tag}.json`);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}"""
new = """function sourceMeta(from, family, tag) {
  const p = path.join(ROOT, 'eval', 'runs', from, 'meta', family, `${tag}.json`);
  if (!fs.existsSync(p)) return null;
  const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
  // Two spellings exist in the tree: the corpus run writes directiveSha256/directiveWords, the steering measure
  // writes directive_sha256/words. Normalise, and keep null when the source genuinely has none.
  return {
    model: raw.model || null,
    axis: raw.axis || 'baseline',
    words: raw.words !== undefined ? Number(raw.words) : (raw.directiveWords !== undefined ? Number(raw.directiveWords) : null),
    directive_sha256: raw.directive_sha256 || raw.directiveSha256 || null,
    delivery: raw.delivery || null,
  };
}"""
assert old in s
s = s.replace(old, new, 1)

old2 = """  const srcMeta = sourceMeta(FROM, family, tag);
  if (!srcMeta) { missing.push({ tag, family, why: 'source meta is missing, so provenance cannot be carried' }); continue; }"""
new2 = """  const srcMeta = sourceMeta(FROM, family, tag);
  if (!srcMeta) { missing.push({ tag, family, why: 'source meta is missing, so provenance cannot be carried' }); continue; }
  if (srcMeta.words === null || !srcMeta.directive_sha256) {
    missing.push({ tag, family, why: 'source meta carries no directive words/hash, so provenance cannot be carried' });
    continue;
  }"""
assert old2 in s
s = s.replace(old2, new2, 1)

io.open(p, 'w', encoding='utf-8').write(s)

# 2) linter: the incumbent baseline is measured, not linted. Linting it would reject the shipped text and then fail
#    gate 7 for every candidate, which is a mechanical refusal of the whole round.
p2 = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\lint_steering_arms.js'
s2 = io.open(p2, encoding='utf-8').read()
old3 = """    const isBareBaseline = spec && spec.axis === 'baseline-none';"""
new3 = """    // `baseline` and `baseline-none` are the incumbent under measurement: the shipped text is not a candidate and
    // is not under test here, so linting it would refuse the round for text nobody is proposing to change.
    const isBareBaseline = spec && (spec.axis === 'baseline-none' || spec.axis === 'baseline');"""
assert old3 in s2
s2 = s2.replace(old3, new3, 1)
io.open(p2, 'w', encoding='utf-8').write(s2)
print('seeder normalises meta; linter skips the incumbent baseline')
