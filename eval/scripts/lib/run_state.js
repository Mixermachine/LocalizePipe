#!/usr/bin/env node
/**
 * run_state.js — what "this cell is finished" and "this cell has not changed" mean, in one place.
 *
 * The translation sweep, the judge and both coverage checkers each used to decide completeness for
 * themselves. That produced the exact bug that wasted a judge pass: `judge_cached_cells.js` enumerated
 * by file existence, so three cells whose translation file contained an empty row were queued for
 * judging while the coverage checker called the same files `partial`. One rule, used everywhere, is the
 * only way those two can never disagree again.
 *
 * No project code depends on this file; it is evaluation tooling under eval/scripts.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..', '..');

/** sha256 of a file's bytes, or null when it cannot be read. */
function sha256File(file) {
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  } catch {
    return null;
  }
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function loadCorpus(file = path.join(ROOT, 'eval', 'dataset', 'mobile_ui_strings_44.json')) {
  const corpus = readJson(file);
  if (!Array.isArray(corpus) || !corpus.length) throw new Error(`corpus unreadable: ${file}`);
  return corpus;
}

function loadDataset(file = path.join(ROOT, 'eval', 'dataset', 'routing_dataset.json')) {
  const ds = readJson(file);
  if (!ds || !ds.languages) throw new Error(`dataset unreadable: ${file}`);
  return ds;
}

/**
 * The completeness verdict for one cell.
 *
 * `complete` means: every corpus row is present, in order, with the same id and source text, and a
 * non-empty normalised translation; the meta exists and names the expected prompt version and (when
 * given) the expected temperature. Anything else is a named state, never a silent skip.
 *
 * Returns the translation sha256 on the complete path, so a verdict can record what it judged and a
 * later run can tell whether the file changed underneath it.
 */
function cellState({ transFile, metaFile, corpus, promptVersion = null, temperature = null }) {
  const arr = readJson(transFile);
  if (!Array.isArray(arr)) return { state: fs.existsSync(transFile) ? 'unparseable' : 'missing' };
  const meta = readJson(metaFile);
  if (!meta) return { state: 'no-meta' };
  if (arr.length !== corpus.length) return { state: `wrong-row-count(${arr.length}/${corpus.length})`, meta };
  for (let i = 0; i < corpus.length; i++) {
    const t = arr[i];
    if (!t || t.id !== corpus[i].id) return { state: `row-${i + 1}-id-mismatch`, meta };
    if (t.source_text !== corpus[i].text) return { state: `row-${i + 1}-source-mismatch`, meta };
    if (!String(t.normalized_translation || '').trim()) return { state: `row-${i + 1}-empty-translation`, meta };
  }
  if (promptVersion && meta.promptVersion !== promptVersion) return { state: `stale-prompt(${meta.promptVersion})`, meta };
  // Temperature 0 is the reference. A missing `options` block is NOT a pass: the old `meta.options &&` guard let a
  // cell with no recorded sampling through as "complete", so its temperature was unproven rather than 0. It is a
  // named state, like every other incompleteness.
  if (temperature !== null) {
    if (!meta.options || typeof meta.options.temperature !== 'number' || !Number.isFinite(meta.options.temperature)) {
      return { state: 'temperature-unrecorded', meta };
    }
    if (meta.options.temperature !== temperature) {
      return { state: `wrong-temperature(${meta.options.temperature})`, meta };
    }
  }
  return { state: 'complete', meta, sha256: sha256File(transFile) };
}

/**
 * Rows whose source has a count placeholder and only one form supplied: plural agreement is impossible
 * there by construction, so a judge must not report it and a checker must not expect it. The pattern
 * lives here so the prompt and the verdict check cannot drift apart.
 *
 * Only counts that govern a noun count: "Step %1$d of %2$d" and "%d%%" do not.
 */
const COUNT_TOKEN = new RegExp(String.raw`%(\d+\$)?d\s+(?![oO]f\b|complete\b|cancel\b)`);

function isSingleFormRow(text) {
  return COUNT_TOKEN.test(String(text || ''));
}

function singleFormRows(translations) {
  return (translations || [])
    .map((t, i) => (isSingleFormRow(t.source_text) ? i + 1 : null))
    .filter(r => r !== null);
}

/**
 * The expected-cell manifest: family/tag → translation sha256 for every cell that was valid when the
 * judging run started. Verification compares against this, never against a hand-typed list of tags
 * that goes stale the moment a failed cell is re-translated.
 */
function manifestPath(dir) {
  return path.join(dir, 'judge_manifest.json');
}

function readManifest(dir) {
  return readJson(manifestPath(dir));
}

function writeManifest(dir, manifest) {
  fs.mkdirSync(dir, { recursive: true });
  const target = manifestPath(dir);
  const tmp = `${target}.${process.pid}.part`;
  fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2));
  fs.renameSync(tmp, target);
  return target;
}

module.exports = {
  ROOT,
  cellState,
  isSingleFormRow,
  loadCorpus,
  loadDataset,
  manifestPath,
  readJson,
  readManifest,
  sha256File,
  singleFormRows,
  writeManifest,
};
