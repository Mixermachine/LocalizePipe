// Lists a GGUF's tensors without loading the weights: names, types and byte sizes, grouped so we can
// see what an `-ot` (--override-tensor) placement would actually move. Reads only the header and the
// tensor-info table, never the data section.
//
// Usage: node eval/scripts/gguf_tensors.js <file.gguf> [--pattern=regex] [--limit=40]
const fs = require('fs');

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const opt = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const PATTERN = opt('pattern', '');
const LIMIT = Number(opt('limit', '25'));

if (!file || !fs.existsSync(file)) {
  console.error('usage: node eval/scripts/gguf_tensors.js <file.gguf> [--pattern=regex] [--limit=N]');
  process.exit(1);
}

const fd = fs.openSync(file, 'r');
let offset = 0;
let buf = Buffer.alloc(0);
let pos = 0;

function ensure(n) {
  if (pos + n <= buf.length) return;
  const size = Math.max(n, 4 << 20);
  const next = Buffer.alloc(size);
  const read = fs.readSync(fd, next, 0, size, offset + buf.length);
  buf = Buffer.concat([buf.subarray(pos), next.subarray(0, read)]);
  offset += pos;
  pos = 0;
  if (buf.length < n) throw new Error(`unexpected end of file near offset ${offset}`);
}
const u8 = () => { ensure(1); return buf[pos++]; };
const u16 = () => { ensure(2); const v = buf.readUInt16LE(pos); pos += 2; return v; };
const u32 = () => { ensure(4); const v = buf.readUInt32LE(pos); pos += 4; return v; };
const u64 = () => { ensure(8); const v = Number(buf.readBigUInt64LE(pos)); pos += 8; return v; };
const i8 = () => { ensure(1); const v = buf.readInt8(pos); pos++; return v; };
const i16 = () => { ensure(2); const v = buf.readInt16LE(pos); pos += 2; return v; };
const i32 = () => { ensure(4); const v = buf.readInt32LE(pos); pos += 4; return v; };
const i64 = () => { ensure(8); const v = Number(buf.readBigInt64LE(pos)); pos += 8; return v; };
const f32 = () => { ensure(4); const v = buf.readFloatLE(pos); pos += 4; return v; };
const f64 = () => { ensure(8); const v = buf.readDoubleLE(pos); pos += 8; return v; };
const str = () => { const n = u64(); ensure(n); const s = buf.toString('utf8', pos, pos + n); pos += n; return s; };

const KV_TYPES = {
  0: ['UINT8', u8], 1: ['INT8', i8], 2: ['UINT16', u16], 3: ['INT16', i16],
  4: ['UINT32', u32], 5: ['INT32', i32], 6: ['FLOAT32', f32], 7: ['BOOL', u8],
  8: ['STRING', str], 9: ['ARRAY', null], 10: ['UINT64', u64], 11: ['INT64', i64], 12: ['FLOAT64', f64],
};

function readValue(type) {
  const [name, fn] = KV_TYPES[type] || ['UNKNOWN', null];
  if (name === 'ARRAY') {
    const inner = u32();
    const count = u64();
    const innerName = (KV_TYPES[inner] || ['UNKNOWN'])[0];
    const values = [];
    const keep = ['STRING', 'UINT32', 'INT32', 'UINT64', 'INT64', 'FLOAT32', 'BOOL'].includes(innerName) && count <= 16;
    for (let i = 0; i < count; i++) {
      const v = readValue(inner);
      if (keep) values.push(v);
    }
    return count <= 16 ? values : `<${count} × ${innerName}>`;
  }
  if (!fn) throw new Error(`unknown kv type ${type}`);
  return fn();
}

const TENSOR_BYTES_PER_ELEM = {
  0: 4, 1: 2, 2: 18 / 32, 3: 20 / 32, 6: 22 / 32, 7: 24 / 32, 8: 34 / 32, 9: 36 / 32,
  10: 84 / 256, 11: 110 / 256, 12: 144 / 256, 13: 176 / 256, 14: 210 / 256, 15: 292 / 256,
  16: 66 / 256, 17: 74 / 256, 18: 98 / 256, 19: 50 / 256, 20: 18 / 256, 21: 38 / 256,
  22: 82 / 256, 23: 136 / 256, 24: 56 / 256, 25: 34 / 256, 26: 146 / 256, 27: 24 / 256,
  28: 2, 30: 2,
};
const TENSOR_TYPE_NAME = {
  0: 'F32', 1: 'F16', 2: 'Q4_0', 3: 'Q4_1', 6: 'Q5_0', 7: 'Q5_1', 8: 'Q8_0', 9: 'Q8_1',
  10: 'Q2_K', 11: 'Q3_K', 12: 'Q4_K', 13: 'Q5_K', 14: 'Q6_K', 15: 'Q8_K', 30: 'BF16',
};

const magic = buf.toString('latin1', 0, 0); // placeholder, real check below
ensure(4);
if (buf.toString('latin1', pos, pos + 4) !== 'GGUF') {
  console.error(`${file}: not a GGUF file`);
  process.exit(1);
}
pos += 4;
const version = u32();
const tensorCount = u64();
const kvCount = u64();

const metadata = {};
for (let i = 0; i < kvCount; i++) {
  const key = str();
  const type = u32();
  const value = readValue(type);
  if (String(key).startsWith('tokenizer.') && Array.isArray(value) && value.length > 16) continue;
  metadata[key] = value;
}

const tensors = [];
for (let i = 0; i < tensorCount; i++) {
  const name = str();
  const nDims = u32();
  let elements = 1;
  const dims = [];
  for (let d = 0; d < nDims; d++) { const dim = u64(); dims.push(dim); elements *= dim; }
  const type = u32();
  const dataOffset = u64();
  const bpe = TENSOR_BYTES_PER_ELEM[type];
  tensors.push({
    name, dims, elements, type: TENSOR_TYPE_NAME[type] || `type${type}`, bytes: bpe ? Math.round(elements * bpe) : null,
  });
}

fs.closeSync(fd);

const sum = (list) => list.reduce((a, t) => a + (t.bytes || 0), 0);
const gb = (bytes) => +(bytes / 1e9).toFixed(2);

const isExpert = (n) => /_exps\./.test(n);
const isSharedExpert = (n) => /_shexp\./.test(n);
const isRouter = (n) => /ffn_gate_inp\./.test(n);
const isAttention = (n) => /attn_/.test(n);
const isEmbed = (n) => /token_embd|output\.weight|output_norm/.test(n);
const rest = (n) => !isExpert(n) && !isSharedExpert(n) && !isRouter(n) && !isAttention(n) && !isEmbed(n);

console.log(`file: ${file}`);
console.log(`gguf v${version}, ${tensorCount} tensors, ${kvCount} metadata keys`);
for (const key of ['general.architecture', 'general.name', 'general.file_type']) {
  if (metadata[key] !== undefined) console.log(`  ${key} = ${JSON.stringify(metadata[key])}`);
}
const metaCounts = ['block_count', 'expert_count', 'expert_used_count']
  .map((k) => `${k}=${metadata[`${metadata['general.architecture']}.${k}`]}`).join(' ');
if (metaCounts.trim()) console.log(`  ${metaCounts}`);

const groups = [
  ['expert weights (_exps)', tensors.filter((t) => isExpert(t.name))],
  ['shared expert (_shexp)', tensors.filter((t) => isSharedExpert(t.name))],
  ['router (ffn_gate_inp)', tensors.filter((t) => isRouter(t.name))],
  ['attention (attn_*)', tensors.filter((t) => isAttention(t.name))],
  ['embedding / output', tensors.filter((t) => isEmbed(t.name))],
  ['everything else', tensors.filter((t) => rest(t.name))],
];

console.log('\n=== weight groups ===');
for (const [label, list] of groups) {
  console.log(`${label.padEnd(24)} ${String(list.length).padStart(4)} tensors  ${String(gb(sum(list))).padStart(7)} GB`);
}
console.log(`${'TOTAL'.padEnd(24)} ${String(tensors.length).padStart(4)} tensors  ${String(gb(sum(tensors))).padStart(7)} GB`);

if (PATTERN) {
  const re = new RegExp(PATTERN);
  const hit = tensors.filter((t) => re.test(t.name));
  console.log(`\n=== matches for /${PATTERN}/ ===`);
  console.log(`${hit.length} tensors, ${gb(sum(hit))} GB`);
  for (const t of hit.slice(0, LIMIT)) console.log(`  ${t.name.padEnd(44)} ${t.dims.join('×')} ${t.type} ${(t.bytes / 1e6).toFixed(1)} MB`);
} else {
  console.log('\n=== largest tensors ===');
  for (const t of [...tensors].sort((a, b) => (b.bytes || 0) - (a.bytes || 0)).slice(0, LIMIT)) {
    console.log(`  ${t.name.padEnd(44)} ${t.dims.join('×')} ${t.type} ${((t.bytes || 0) / 1e6).toFixed(1)} MB`);
  }
}
