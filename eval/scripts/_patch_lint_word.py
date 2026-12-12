import io
p = r'C:\git\LocalizePipe-2026-10-29\eval\scripts\lint_steering_arms.js'
s = io.open(p, encoding='utf-8').read()
old = """      if (hits.length) problems.push(`corpus phrase \"${hits[0]}\"`);"""
new = """      if (hits.length) problems.push(`corpus phrase \"${hits[0]}\"`);

      // The n-gram check above cannot see a single distinctive corpus word (\"significantly\"), and a single word is
      // exactly what a directive reaches for when it wants to name a defect. Long words only, so ordinary English
      // vocabulary in a directive is not rejected wholesale.
      const corpusWords = new Set(sources.flatMap(x => x.match(/[a-z]{8,}/g) || []));
      const quoted = [...new Set((text.toLowerCase().match(/[a-z]{8,}/g) || []))].filter(w => corpusWords.has(w));
      if (quoted.length) problems.push(`corpus word \"${quoted[0]}\"`);"""
assert old in s, 'anchor missing'
s = s.replace(old, new, 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('single-word corpus check added')
