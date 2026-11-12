/**
 * token_slots.js
 *
 * Named-slot extraction and order-sensitive verification for UI translation.
 *
 * Rationale: printf conversion letters ('s', 'd', '.1f') are meaningless to a model
 * and invite corruption when quoted in a prompt. What actually prevents reordering
 * mistakes is an ordinal, named slot skeleton bound to the exact source tokens.
 *
 * A placeholder is named by the strongest identity available:
 *   1. The name written in the source itself   {username}      -> "username"
 *   2. ICU argument name                        {count, plural, ...} -> "plural-count"
 *   3. The positional index written in the source %2$s         -> "arg2"
 *   4. Otherwise, ordinal position               %s            -> "ph1"
 *
 * Currency prefixes ($, EUR, GBP, JPY) are bound into the slot so the model cannot
 * separate the symbol from its token.
 */

const POSITIONAL = /%(\d+)\$[-+ 0#']*\d*(?:\.\d+)?[sdifeEgGxXoc]/;
const PRINTF = /%[-+ 0#']*\d*(?:\.\d+)?[sdifeEgGxXoc]/;
const ESCAPED_PERCENT = /%%/;

function findIcuBlocks(text) {
  const blocks = [];
  const stack = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{') stack.push(i);
    else if (text[i] === '}') {
      const start = stack.pop();
      if (start === undefined) continue;
      if (stack.length === 0) blocks.push({ start, end: i + 1, text: text.slice(start, i + 1) });
    }
  }
  return blocks;
}

/**
 * Extract ordered slots from a source string.
 * @returns {Array<{index:number,name:string,kind:string,value:string,start:number,end:number}>}
 */
function extractSlots(source) {
  const slots = [];
  const claimed = [];

  const overlaps = (s, e) => claimed.some(c => !(e <= c.start || s >= c.end));

  // 1. ICU / named brace blocks
  for (const b of findIcuBlocks(source)) {
    const inner = b.text.slice(1, -1);
    const isIcu = /,\s*(plural|select|selectordinal)\s*,/i.test(inner);
    let name;
    let kind;
    if (isIcu) {
      const argName = inner.split(',')[0].trim();
      const type = inner.split(',')[1].trim().toLowerCase();
      name = `${type}-${argName}`;
      kind = 'icu-block';
    } else {
      name = inner.trim();
      kind = 'named';
    }
    slots.push({ name, kind, value: b.text, start: b.start, end: b.end });
    claimed.push(b);
  }

  // 2. XML / HTML tags
  const tagRe = /<[^<>]{1,200}>/g;
  let m;
  while ((m = tagRe.exec(source)) !== null) {
    if (overlaps(m.index, m.index + m[0].length)) continue;
    const tagName = (m[0].match(/^<\/?\s*([a-zA-Z][\w:-]*)/) || [])[1] || 'tag';
    slots.push({ name: `tag-${tagName}`, kind: 'tag', value: m[0], start: m.index, end: m.index + m[0].length });
    claimed.push({ start: m.index, end: m.index + m[0].length });
  }

  // 3. printf tokens (positional then anonymous), with any currency prefix bound in
  const tokenRe = /(%(?:\d+\$)?[-+0#']*\d*(?:\.\d+)?[sdifeEgGxXoc]|%%)/g;
  while ((m = tokenRe.exec(source)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;

    if (m[0] === '%%') {
      slots.push({ name: 'percent', kind: 'escaped-percent', value: '%%', start, end });
      claimed.push({ start, end });
      continue;
    }

    const before = source.slice(Math.max(0, start - 1), start);
    const bindCurrency = /[$€£¥]/.test(before);
    const value = (bindCurrency ? before : '') + m[0];
    const vStart = bindCurrency ? start - 1 : start;

    const pos = m[0].match(POSITIONAL);
    let name;
    let kind;
    if (pos) {
      name = `arg${pos[1]}`;
      kind = 'positional';
    } else {
      kind = 'anonymous';
      name = null; // assigned after ordering
    }
    slots.push({ name, kind, value, start: vStart, end });
    claimed.push({ start: vStart, end });
  }

  // Order by appearance, then assign ordinal names to anonymous slots
  slots.sort((a, b) => a.start - b.start);
  let anon = 0;
  for (const s of slots) {
    if (!s.name) { anon++; s.name = `ph${anon}`; }
  }
  slots.forEach((s, i) => { s.index = i + 1; });
  return slots;
}

/**
 * Build the named-slot manifest block injected into the prompt.
 * Returns '' when the string has no slots.
 */
function buildSlotManifest(source) {
  const slots = extractSlots(source);
  if (!slots.length) return '';

  const lines = ['Fixed slots, in this exact order:'];
  for (const s of slots) {
    lines.push(`  ${s.index}. ${s.name} = ${s.value}`);
  }
  lines.push('Translate only the surrounding words. Reproduce every slot value character for character, each one in its numbered position.');
  return lines.join('\n');
}

/**
 * Order-sensitive verification of a translation against its source slots.
 *
 * Correct semantics depend on the slot kind:
 *   positional (%1$s)  -> order is FREE; only the index multiset must match.
 *                         Reordering is legitimate localisation, the runtime binds by index.
 *   anonymous (%s, %d) -> order is FIXED; these carry no index, so a swap is silent corruption.
 *   tags               -> sequence must match (nesting/truncation is a real defect).
 *   ICU blocks          -> structure must match (arg name, type, branch keys, '#' per branch);
 *                         the text inside branches is meant to be translated.
 */
function checkPositional(source, output, issues) {
  const idx = (t) => {
    const m = t.match(/%(\d+)\$/);
    return m ? m[1] : null;
  };
  const srcTokens = extractSlots(source).filter(s => s.kind === 'positional');
  if (!srcTokens.length) return;

  const srcIdx = srcTokens.map(s => idx(s.value)).sort();
  const outTokens = (output.match(/%(\d+)\$[-+0#']*\d*(?:\.\d+)?[sdifeEgGxXoc]/g) || []).map(idx).sort();

  if (srcIdx.join(',') !== outTokens.join(',')) {
    issues.push({ type: 'positional-index-mismatch', expected: srcIdx, actual: outTokens });
    return;
  }
  // Currency binding must survive for every positional token that had one
  for (const s of srcTokens) {
    if (s.value.startsWith('$') || s.value.startsWith('EUR')) {
      if (!output.includes(s.value)) {
        issues.push({ type: 'currency-detached', name: s.name, value: s.value });
      }
    }
  }
}

function checkAnonymous(source, output, issues) {
  const srcAnon = extractSlots(source).filter(s => s.kind === 'anonymous');
  if (!srcAnon.length) return;

  // Ordered walk: anonymous tokens must appear in their original relative order
  let cursor = 0;
  for (const s of srcAnon) {
    const bare = s.value.replace(/^[$€£¥]/, '');
    const at = output.indexOf(bare, cursor);
    if (at === -1) {
      const anywhere = output.indexOf(bare);
      issues.push(anywhere === -1
        ? { type: 'missing', name: s.name, value: bare }
        : { type: 'reordered', name: s.name, value: bare });
      if (anywhere > -1) cursor = anywhere + bare.length;
      continue;
    }
    cursor = at + bare.length;
    if (s.value !== bare && !output.includes(s.value)) {
      issues.push({ type: 'currency-detached', name: s.name, value: s.value });
    }
  }
}

function checkTags(source, output, issues) {
  const srcTags = extractSlots(source).filter(s => s.kind === 'tag');
  if (!srcTags.length) return;

  const srcSeq = srcTags.map(t => t.value);
  const outSeq = (output.match(/<[^<>]{1,200}>/g) || []);

  if (srcSeq.length !== outSeq.length) {
    issues.push({ type: 'tag-count-mismatch', expected: srcSeq.length, actual: outSeq.length });
  }
  const n = Math.min(srcSeq.length, outSeq.length);
  for (let i = 0; i < n; i++) {
    if (srcSeq[i] !== outSeq[i]) {
      issues.push({ type: 'tag-mismatch', index: i + 1, expected: srcSeq[i], actual: outSeq[i] });
      break;
    }
  }
}

function checkIcu(source, output, issues) {
  const srcIcu = extractSlots(source).filter(s => s.kind === 'icu-block');
  if (!srcIcu.length) return;

  const structure = (block) => {
    const inner = block.slice(1, -1);
    const parts = inner.split(',').map(x => x.trim());
    const argName = parts[0];
    const type = (parts[1] || '').toLowerCase();
    const branches = inner.slice(inner.indexOf(type) + type.length);
    const keys = [...branches.matchAll(/([a-z]+)\s*\{/gi)].map(m => m[1].toLowerCase()).sort();
    return { argName, type, keys: keys.join(',') };
  };

  const srcStruct = srcIcu.map(s => structure(s.value));
  const outBlocks = findIcuBlocks(output).filter(b => /,\s*(plural|select|selectordinal)\s*,/i.test(b.text));
  const outStruct = outBlocks.map(b => structure(b.text));

  for (const want of srcStruct) {
    const hit = outStruct.find(o => o.argName === want.argName && o.type === want.type && o.keys === want.keys);
    if (!hit) {
      issues.push({ type: 'icu-structure-mismatch', argName: want.argName, expectedKeys: want.keys });
    }
  }
}

function verifySlots(source, output) {
  const src = extractSlots(source);
  if (!src.length) return { ok: true, issues: [] };

  const issues = [];
  checkPositional(source, output, issues);
  checkAnonymous(source, output, issues);
  checkTags(source, output, issues);
  checkIcu(source, output, issues);

  // Escaped percent must survive as often as it appears in the source
  const srcPct = (source.match(/%%/g) || []).length;
  const outPct = (output.match(/%%/g) || []).length;
  if (outPct < srcPct) issues.push({ type: 'escaped-percent-lost', expected: srcPct, actual: outPct });

  return { ok: issues.length === 0, issues };
}

module.exports = { extractSlots, buildSlotManifest, verifySlots };

if (require.main === module) {
  const data = require('../../eval_dataset/mobile_ui_strings_44.json');
  for (const s of data) {
    const slots = extractSlots(s.text);
    if (!slots.length) continue;
    console.log(`${s.id}`);
    console.log(`  src     ${JSON.stringify(s.text)}`);
    console.log(`  slots   ${slots.map(x => `${x.index}.${x.name}=${x.value}`).join('  ')}`);
  }
}
