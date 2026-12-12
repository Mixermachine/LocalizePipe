#!/usr/bin/env node
/**
 * language_names.js — the English name of a target language, from the tag when the dataset has none.
 *
 * The frozen dataset gives 111 of its 230 languages a `displayName` that is just the tag, so the prompt
 * read "Translate from English to ja (ja)". A model told the target is "ja" has no target; a judge told
 * the same has no language to check the text against. The dataset is not edited — routing data, gold
 * files and dataset hashes must stay as they are — so the name is derived where the prompt is built.
 *
 * ICU already knows these names, including script qualifiers (`bm-Latn` -> "Bambara (Latin)"), which is
 * why this is a resolver and not a hand-written table.
 */

const DISPLAY = (() => {
  try { return new Intl.DisplayNames(['en'], { type: 'language' }); } catch { return null; }
})();

/** True when a name is missing or is just the tag — the condition this resolver exists for. */
function isTagLike(tag, name) {
  const n = String(name || '').trim();
  if (!n) return true;
  if (n.toLowerCase() === String(tag || '').toLowerCase()) return true;
  // "ja", "ar-EG", "ber-Latn": a bare BCP-47 subtag, with no space and no capitalised word.
  return /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(n);
}

/**
 * ICU has no English name for six of these base codes, so it returns the code itself with the qualifier
 * ("ber (Latin)"). A short table beats a silent "ber" — the names are the standard English ones.
 */
const ICU_GAPS = {
  ber: 'Tamazight',
  grt: 'Garo',
  hoc: 'Ho',
  lif: 'Limbu',
  ndc: 'Ndau',
  unr: 'Mundari',
};

/** "ber (Latin)" is still the bare code, just decorated: ICU's way of admitting it does not know. */
function startsWithBaseCode(tag, name) {
  const base = String(tag || '').split('-')[0];
  return new RegExp(`^${base}([ (]|$)`, 'i').test(String(name || ''));
}

/**
 * @returns {{name: string, source: 'dataset'|'intl'|'override'|'tag'}}
 * `tag` is only ever returned as a last resort, and callers that care can see it in `source`.
 */
function resolveLanguageName(tag, displayName) {
  if (!isTagLike(tag, displayName)) return { name: String(displayName).trim(), source: 'dataset' };
  let derived = null;
  if (DISPLAY) {
    try { derived = DISPLAY.of(String(tag)); } catch { derived = null; }
  }
  if (derived && !isTagLike(tag, derived) && !startsWithBaseCode(tag, derived)) {
    return { name: derived, source: 'intl' };
  }
  const base = String(tag).split('-')[0];
  if (ICU_GAPS[base]) {
    // Keep the script qualifier ICU already produced: "Tamazight (Latin)".
    const qualifier = derived && /\(([^)]+)\)\s*$/.test(derived) ? ` (${derived.match(/\(([^)]+)\)\s*$/)[1]})` : '';
    return { name: `${ICU_GAPS[base]}${qualifier}`, source: 'override' };
  }
  return { name: String(displayName || tag || '').trim(), source: 'tag' };
}

module.exports = { resolveLanguageName, isTagLike, startsWithBaseCode };
