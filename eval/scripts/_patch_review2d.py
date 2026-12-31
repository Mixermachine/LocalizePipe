import io

# 1) coverage: an inline declaration must carry a kind too, or the file gate is bypassable from the command line.
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\check_measurement_coverage.js'
s = io.open(p, encoding='utf-8').read()
old = """const inline = String(arg('declare', '') || '').split(',').map(x => x.trim()).filter(Boolean);
for (const spec of inline) {
  const eq = spec.indexOf('=');
  const key = eq < 0 ? null : spec.slice(0, eq);
  const reason = eq < 0 ? '' : spec.slice(eq + 1);
  if (!key || !reason) fail(4, `--declare entry "${spec}" is tag:family=<reason>`);
  declared.set(key, reason);
}"""
new = """// Inline declarations are for a first look only. They must name a kind, because a bare reason is exactly the
// "could not source strings" bypass this gate exists to close.
const inline = String(arg('declare', '') || '').split(',').map(x => x.trim()).filter(Boolean);
for (const spec of inline) {
  const eq = spec.indexOf('=');
  const key = eq < 0 ? null : spec.slice(0, eq);
  const value = eq < 0 ? '' : spec.slice(eq + 1);
  const colon = value.indexOf(':');
  const kind = colon < 0 ? null : value.slice(0, colon).trim();
  const reason = colon < 0 ? '' : value.slice(colon + 1).trim();
  if (!key || !reason || !KINDS.has(kind)) {
    fail(4, `--declare entry "${spec}" is tag:family=<kind>:<reason>, kind in ${[...KINDS].join('|')}`);
  }
  declared.set(key, reason);
}"""
assert old in s, 'inline declare anchor'
s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8').write(s)

# 2) seeder: copy the source metadata instead of inventing an empty directive and a guessed model.
p2 = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\seed_round_from_translations.js'
s2 = io.open(p2, encoding='utf-8').read()
old2 = """const EMPTY_SHA = require('crypto').createHash('sha256').update('').digest('hex');"""
new2 = """// The source meta is the only honest provenance for carried bytes: it records the directive that produced them,
// its word count and the model that ran. Inventing an empty hash here made a real 27-word shipped instruction look
// like "no directive", which is how a fabricated baseline gets past the provenance gate.
function sourceMeta(from, family, tag) {
  const p = path.join(ROOT, 'eval', 'runs', from, 'meta', family, `${tag}.json`);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}"""
assert old2 in s2
s2 = s2.replace(old2, new2, 1)

old3 = """      arm: ARM,
      directive_sha256: EMPTY_SHA,     // the baseline arm carries no directive, and says so in bytes
      carried_from: FROM,
    };
  });"""
new3 = """      arm: ARM,
      directive_sha256: (srcMeta && srcMeta.directive_sha256) || null,
      carried_from: FROM,
    };
  });"""
assert old3 in s2
s2 = s2.replace(old3, new3, 1)

old4 = """  const outFile = path.join(outDir, `${tag}.json`);"""
new4 = """  const srcMeta = sourceMeta(FROM, family, tag);
  if (!srcMeta) { missing.push({ tag, family, why: 'source meta is missing, so provenance cannot be carried' }); continue; }
  const outFile = path.join(outDir, `${tag}.json`);"""
assert old4 in s2
s2 = s2.replace(old4, new4, 1)

old5 = """      axis: 'baseline-none',
      words: 0,
      directive_sha256: EMPTY_SHA,"""
new5 = """      axis: srcMeta.axis || 'baseline',
      words: Number(srcMeta.words || 0),
      directive_sha256: srcMeta.directive_sha256,"""
assert old5 in s2
s2 = s2.replace(old5, new5, 1)

old6 = """      model: MODEL[family] || family,"""
new6 = """      // The model that actually produced the bytes, not the family's pinned tag.
      model: srcMeta.model || MODEL[family] || family,"""
assert old6 in s2
s2 = s2.replace(old6, new6, 1)

io.open(p2, 'w', encoding='utf-8').write(s2)
print('inline kind + honest seeding')
