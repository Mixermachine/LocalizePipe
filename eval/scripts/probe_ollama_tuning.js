// Can we tell whether the operator tuned models for this machine?
// Ollama keeps the Modelfile artifacts per tag: parameters, system, template, modelfile.
const BASE = 'http://127.0.0.1:11434';

const post = async (path, body) => {
  const r = await fetch(BASE + path, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  return r.json();
};

const show = (model) => post('/api/show', { model });

(async () => {
  const version = await (await fetch(BASE + '/api/version')).json();
  const tags = await (await fetch(BASE + '/api/tags')).json();
  console.log(`ollama ${version.version}\n`);

  const rows = [];
  for (const m of tags.models || []) {
    const s = await show(m.name);
    const params = (s.parameters || '').trim();
    rows.push({
      name: m.name,
      sizeGb: +(m.size / 1e9).toFixed(2),
      modified: m.modified_at,
      params,
      paramCount: params ? params.split('\n').filter(Boolean).length : 0,
      systemLen: (s.system || '').length,
      templateLen: (s.template || '').length,
      modelfileLen: (s.modelfile || '').length,
      keys: Object.keys(s).sort().join(','),
    });
  }

  console.log('=== per-tag Modelfile artifacts ===');
  for (const r of rows) {
    console.log(`\n${r.name}  ${r.sizeGb} GB  modified=${r.modified}`);
    console.log(`  params(${r.paramCount}): ${r.params ? JSON.stringify(r.params) : '(none)'}`);
    console.log(`  system=${r.systemLen}B  template=${r.templateLen}B  modelfile=${r.modelfileLen}B`);
  }

  console.log('\n=== base vs -opt deltas ===');
  const byName = new Map(rows.map((r) => [r.name, r]));
  for (const [name, r] of byName) {
    if (!name.endsWith('-opt')) continue;
    const base = byName.get(name.replace(/-opt$/, ''));
    if (!base) { console.log(`\n${name}: no stock counterpart installed`); continue; }
    const diff = [];
    if (r.params !== base.params) diff.push(`params: ${JSON.stringify(base.params)} -> ${JSON.stringify(r.params)}`);
    if (r.systemLen !== base.systemLen) diff.push(`system: ${base.systemLen} -> ${r.systemLen}`);
    if (r.templateLen !== base.templateLen) diff.push(`template: ${base.templateLen} -> ${r.templateLen}`);
    if (r.sizeGb !== base.sizeGb) diff.push(`size: ${base.sizeGb} -> ${r.sizeGb} GB`);
    console.log(`\n${name}: ${diff.length ? diff.join('\n  ') : 'identical to stock'}`);
  }

  console.log('\n=== keys returned by /api/show ===');
  console.log(' ', rows[0]?.keys);
})();
