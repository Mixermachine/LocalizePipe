#!/usr/bin/env node
/**
 * The translation prompt, in one place and testable without a GPU.
 *
 * Two things were wrong with the prompts this replaces:
 *
 *  1. `context` was collected per string, stored with every record, and never sent to the model. So
 *     "Close" was translated as the dismiss action even where its context said "proximity label
 *     (e.g. 'Close to you')" — the model was never told.
 * The placement line is deliberately one sentence, positive, and free of examples from the corpus:
 * the steering rules forbid lexical substitutions and quoted test phrases.
 */

/**
 * @param {object} o
 * @param {string} o.modelId   Ollama model name, decides the chat template
 * @param {string} o.text      source string
 * @param {string} o.name      target language display name ("German")
 * @param {string} o.tag       target tag ("de")
 * @param {string} [o.directive] per-language steering directive (already budget-checked)
 * @param {string} [o.context]   where the string appears, from the corpus
 */
function buildTranslationPrompt(o) {
  const {
    modelId, text, tag,
    directive = '', context = '',
  } = o;
  // The dataset names 111 of 230 languages by tag alone, so the prompt used to read
  // "Translate from English to ja (ja)". Resolved here, once, so no caller can pass the bad name through.
  const name = require('./language_names').resolveLanguageName(tag, o.name).name;

  const d = String(directive || '').trim();
  const ctx = String(context || '').replace(/\s+/g, ' ').trim();

  // Placement is stated as fact, with the instruction that it is not to be translated or mentioned.
  // Where it is stated is not cosmetic: Index-Translate is a ChatML completion model, so a placement
  // sentence printed in the user turn gets continued into the answer — measured at 59 echoed rows in
  // 65 German cells. The same sentence in the system turn echoes nowhere and still fixes the sense
  // ("Close" in a proximity label -> "In der Nähe", not the dismiss "Schließen"). Gemma's template has
  // no such failure mode; there the placement stays in the single user turn.
  const contextLine = ctx
    ? `Placement (use it to choose the sense; do not translate it, do not mention it): ${ctx}`
    : '';

  if (String(modelId).toLowerCase().includes('index')) {
    const system = [
      'You are a professional mobile application UI localization engine.',
      `Translate from English to ${name} (${tag}).`,
      'Translate as concise mobile application microcopy.',
      'Return only the translated text with zero commentary or preamble.',
      'Keep every placeholder and tag exactly as written.',
      d,
      contextLine,
    ].filter(Boolean).join('\n');
    // The user turn is the request and nothing else: a placement sentence here is continued into the
    // completion by this template, which is how 59 of 65 German cells echoed it.
    const user = `Text: ${text}`;
    // Pre-closed empty think block: Qwen otherwise starts a reasoning monologue that lands in the
    // output, which is how one string came back as an English plan instead of a translation.
    return `<|im_start|>system\n${system}<|im_end|>\n<|im_start|>user\n${user}<|im_end|>\n<|im_start|>assistant\n<think>\n</think>\n`;
  }

  const body = [
    `You are a professional English to ${name} (${tag}) mobile application translator.`,
    'Translate as concise mobile application microcopy.',
    'Return only the translated text with zero commentary.',
    'Keep every placeholder and tag exactly as written.',
    d,
  ].filter(Boolean).join('\n');
  const userPart = [body, contextLine, `Source:\n${text}`].filter(Boolean).join('\n\n');
  return `<start_of_turn>user\n${userPart}<end_of_turn>\n<start_of_turn>model\n`;
}

/**
 * The prompt's identity. Bumped whenever the wording changes, so every artefact produced by it
 * can say which prompt made it. A verdict or translation without this cannot be compared with one
 * produced by another version.
 */
const PROMPT_VERSION = 'v5-raw-delivery-and-named-language';

module.exports = { buildTranslationPrompt, PROMPT_VERSION };
