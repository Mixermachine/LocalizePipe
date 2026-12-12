// Measures what actually stays resident in VRAM when families are used back to back.
// Local only: talks to 127.0.0.1:11434 and never touches a remote host.
const fs = require('fs');
const HOST = 'http://127.0.0.1:11434';
const OUT = 'eval/reports/residency_local.json';

const progress = (msg) => process.stdout.write(`\r\x1b[K${msg}`);

async function ps() {
  const r = await fetch(`${HOST}/api/ps`);
  const d = await r.json();
  return (d.models || []).map((m) => ({ name: m.name, sizeGb: +(m.size / 1e9).toFixed(2), vramGb: +((m.size_vram || 0) / 1e9).toFixed(2) }));
}

async function load(model, keepAlive) {
  progress(`loading ${model} (keep_alive=${keepAlive}) ...`);
  const t0 = Date.now();
  const r = await fetch(`${HOST}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, prompt: 'hello', stream: false, keep_alive: keepAlive }),
  });
  if (!r.ok) throw new Error(`${model} -> HTTP ${r.status} ${await r.text()}`);
  await r.json();
  progress(`${model} ready in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  return +((Date.now() - t0) / 1000).toFixed(1);
}

(async () => {
  const report = { host: HOST, steps: [] };
  const a = 'index-translate:9b';
  const b = 'translategemma:12b';

  report.steps.push({ step: 'baseline', resident: await ps() });
  report.loadA = await load(a, '5m');
  report.steps.push({ step: `after loading ${a}`, resident: await ps() });

  report.loadB = await load(b, '5m');
  report.steps.push({ step: `after loading ${b} (without unloading ${a})`, resident: await ps() });

  // Now the policy the plugin relies on: an explicit unload.
  await fetch(`${HOST}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: a, keep_alive: 0 }),
  });
  await new Promise((r) => setTimeout(r, 2500));
  report.steps.push({ step: `after explicit keep_alive=0 on ${a}`, resident: await ps() });

  await fetch(`${HOST}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: b, keep_alive: 0 }),
  });
  await new Promise((r) => setTimeout(r, 2500));
  report.steps.push({ step: `after explicit keep_alive=0 on ${b}`, resident: await ps() });

  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log('\n' + JSON.stringify(report.steps, null, 2));
})().catch((e) => {
  console.error('\nFAILED:', e.message);
  fs.writeFileSync(OUT, JSON.stringify({ error: e.message }, null, 2));
  process.exitCode = 1;
});
