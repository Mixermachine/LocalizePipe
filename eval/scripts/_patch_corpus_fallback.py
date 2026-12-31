import io
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\measure_steering_arms.js'
s = io.open(p, encoding='utf-8').read()

old = """function cellRows(family, tag) {
  const p = path.join(TRANS, family, `${tag}.json`);
  if (!fs.existsSync(p)) return null;"""
new = """function cellRows(family, tag) {
  const p = path.join(TRANS, family, `${tag}.json`);
  // A cell with no baseline translation used to be skipped, which quietly deleted a family from the round: an
  // Icelandic cell existed on two of four models for exactly this reason. The sources are the corpus, not the
  // baseline cell, so a missing baseline is not a reason to skip - it is a reason to build the cell.
  if (!fs.existsSync(p)) {
    const corpus = require('./lib/corpus');
    if (!corpus.length) return null;
    console.log(`  source ${family}/${tag}: no baseline cell, using corpus sources (${corpus.length} rows)`);
    return corpus.map((row, index) => ({ index, id: row.id, source_text: row.text, context: row.context, from_corpus: true }));
  }"""
assert old in s, 'cellRows anchor'
s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('corpus fallback added')
