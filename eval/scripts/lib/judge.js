#!/usr/bin/env node
/**
 * The judge, in one place.
 *
 * Everything that decides what a verdict means and what it costs used to live in each judging script:
 * its own JUDGE constant, its own prompt, its own spawn. That made "switch the judge" a hunt, and made
 * "how much allowance did this use" unanswerable after the fact.
 *
 * The run draws on the ChatGPT (Plus) allowance through Pi's `openai` OAuth provider, not on a billed
 * API key. That allowance is bounded by a 5-hour window and a weekly window, neither of which reports
 * a number we can query - so the ledger below is the only record of what a run consumed.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const PI_LAUNCHER = path.join(os.homedir(), '.pi', 'agent', 'bin', 'pi-launcher.js');
const LEDGER = path.join(ROOT, 'eval', 'reports', 'judge_usage.jsonl');

const DEFAULTS = {
  // GPT-6.2 Sol on Plus: 17-180 local messages per 5h window, the strongest judge with usable headroom.
  model: 'openai/gpt-6.2-sol',
  thinking: 'medium',
  timeoutMs: 300_000,
};

function config(overrides = {}) {
  return {
    model: overrides.model || process.env.JUDGE_MODEL || DEFAULTS.model,
    thinking: overrides.thinking || process.env.JUDGE_THINKING || DEFAULTS.thinking,
    timeoutMs: overrides.timeoutMs || Number(process.env.JUDGE_TIMEOUT_MS) || DEFAULTS.timeoutMs,
  };
}

/**
 * The two self-reports, asked for after the scores so they describe the judgement just made.
 *
 * Neither is folded into a score. They exist to say where a verdict should be doubted - a judge with
 * basic grasp of a language, or one that admits it could not tell - and folding a self-report into a
 * measurement would invent a metric with no ground truth behind it.
 */
function confidenceBlock(languageName) {
  return `ALSO REPORT, after the scores, as integers:
"language_confidence": 0-10, your own competence in ${languageName}. 0 none; 3-4 basic and unreliable grammatical judgement; 5-6 reasonable
but weak on nuance; 7-8 strong lexical and grammatical judgement; 9-10 near-native, including idiom and register.
"evaluation_confidence": 0-10, how sure you are of THIS verdict.
Judge the translation, not your own skill. Be conservative.`;
}

/**
 * Which kind of failure a call produced.
 *
 * The distinction decides money and retries, so it is a classification with an explicit vocabulary
 * rather than a regex over prose that happens to contain the word "auth". Anything unrecognised is
 * `content`: it means the call came back and the answer was unusable, which is the only class a judge
 * can be asked to try again for free of that ambiguity.
 *
 *   auth      — credentials rejected; retrying cannot help, only a person can fix it
 *   window    — the subscription window is spent; retrying now cannot help
 *   throttle  — rate limited; fewer calls at a time may help
 *   timeout   — the call was killed by our own clock
 *   transport — the process or socket failed before an answer existed
 *   content   — an answer arrived and was unusable (no JSON, wrong shape)
 *   invalid   — an answer arrived and the v3 validator refused it; the cell, not the route, is at fault
 *   input     — our own input was unreadable; no provider call could have helped
 */
const ERROR_KINDS = ['auth', 'window', 'throttle', 'timeout', 'transport', 'content', 'input', 'invalid'];
const TERMINAL_KINDS = ['auth', 'window'];

function classifyError(message, code = null, stderr = '') {
  const s = `${message || ''} ${stderr || ''}`.toLowerCase();
  if (/usage limit|weekly limit|limit reached|window.{0,12}(spent|exhausted)|quota.{0,10}(exceeded|reached)/.test(s)) return 'window';
  if (/unauthor|invalid.{0,10}(api.?key|token)|not logged in|login required|oauth|401|403|invalid_grant|revoked/.test(s)) return 'auth';
  if (/rate.?limit|too many requests|429|overloaded|capacity/.test(s)) return 'throttle';
  if (/timeout|timed out|etimedout/.test(s)) return 'timeout';
  if (/econnreset|epipe|socket hang up|network|enotfound|econnrefused|proxy/.test(s)) return 'transport';
  return 'content';
}

/** An error with a classification attached, so a caller never has to re-parse the message. */
function typedError(message, kind, extra = {}) {
  const e = new Error(message);
  e.kind = kind;
  Object.assign(e, extra);
  return e;
}

/** Pull the JSON object out of whatever the model wrapped it in. */
function extractJson(text) {
  let body = String(text).replace(/<think[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '');
  const fenced = body.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) body = fenced[1];
  // Collect every brace-balanced candidate rather than committing to the first `{`. Prose can contain a
  // balanced pair ("Note {example}") before the real answer, and a model can emit two objects; picking the
  // first blob blindly parsed the wrong one or the right one by luck.
  const candidates = [];
  for (let i = 0; i < body.length; i++) {
    if (body[i] !== '{') continue;
    let depth = 0, inString = false, escaped = false, end = -1;
    for (let j = i; j < body.length; j++) {
      const ch = body[j];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === String.fromCharCode(92)) escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') { inString = true; continue; }
      if (ch === '{') depth += 1;
      else if (ch === '}') { depth -= 1; if (depth === 0) { end = j; break; } }
    }
    if (end < 0) continue;                       // unbalanced: truncated answer, skip
    try {
      candidates.push(JSON.parse(body.slice(i, end + 1)));
    } catch { /* not JSON: prose braces, skip */ }
    i = end;                                     // do not rescan inside a parsed object
  }
  // An answer carries a `rows` array; prose examples do not. Two such objects mean the reply is ambiguous
  // and guessing could take a corrective second object for the first draft.
  const answers = candidates.filter(c => c && Array.isArray(c.rows));
  if (answers.length > 1) throw new Error(`ambiguous judge output: ${answers.length} objects with a rows array`);
  if (answers.length === 1) return answers[0];
  if (candidates.length) return candidates[0];
  throw new Error(`no JSON in judge output: ${body.trim().slice(0, 120)}`);
}

/**
 * One judge call. Returns the verdict object and what it cost.
 *
 * `--mode json` rather than text: the plain form tells us nothing about tokens, and tokens are the
 * only currency a subscription allowance has.
 */
function ask(prompt, options = {}) {
  const cfg = config(options);
  return new Promise((resolve, reject) => {
    const argv = [PI_LAUNCHER, '-p', '--no-tools', '--mode', 'json', '--model', cfg.model];
    if (cfg.thinking && cfg.thinking !== 'off') argv.push('--thinking', cfg.thinking);
    argv.push(prompt);

    const started = Date.now();
    const child = spawn(process.execPath, argv, {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
      windowsHide: true,
    });

    let stdout = '', stderr = '', text = '', usage = null, providerError = '';
    const timer = setTimeout(() => {
      child.kill();
      // Killed by our own clock: that is a timeout, never a content problem, or a slow window would
      // exhaust a cell's judgement attempts.
      reject(typedError('judge timeout', 'timeout', { durationMs: Date.now() - started }));
    }, cfg.timeoutMs);
    child.stdout.on('data', chunk => {
      stdout += chunk;
      for (const line of String(chunk).split('\n')) {
        if (!line.trim().startsWith('{')) continue;
        let event;
        try { event = JSON.parse(line); } catch { continue; }
        if (event.message && event.message.errorMessage) providerError = String(event.message.errorMessage);
        if (event.usage && Number(event.usage.totalTokens) > 0) usage = event.usage;
        // Real accounting arrives on the final message, nested in message.usage; the top-level copies
        // during streaming are zeroed placeholders. Reading only the streaming copy made every verdict
        // report 0 tokens, which silently disabled the token budget.
        if (event.message && event.message.usage && Number(event.message.usage.totalTokens) > 0) {
          usage = event.message.usage;
        }
        const delta = event.assistantMessageEvent;
        if (delta && delta.type === 'text_delta' && typeof delta.delta === 'string') text += delta.delta;
      }
    });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) {
        const message = `judge exit ${code}: ${stderr.trim().slice(0, 160)}`;
        return reject(typedError(message, classifyError(message, code, stderr), { durationMs: Date.now() - started, stdout }));
      }
      // A provider refusal (usage window spent, auth revoked) still exits 0 with an empty answer and a
      // session envelope on stdout. Extracting JSON from it used to hand the validator a body without
      // `status`, which counted the dead-provider reply as a judgement attempt against the cell — 124
      // cells lost one attempt each during the 07:25 window exhaustion. Surface it as what it is.
      if (!text.trim() && providerError) {
        return reject(typedError(`judge provider: ${providerError.slice(0, 160)}`, classifyError(providerError), { durationMs: Date.now() - started, stdout }));
      }
      try {
        const verdict = extractJson(text || stdout);
        resolve({ verdict, usage, model: cfg.model, thinking: cfg.thinking, durationMs: Date.now() - started });
      } catch (e) {
        // An answer arrived and was unusable. This is the one class worth another attempt on the same
        // cell, because the next answer may well be well-formed.
        reject(typedError(e.message, 'content', { durationMs: Date.now() - started, stdout }));
      }
    });
  });
}

/**
 * What a run has spent, and the line it must not cross.
 *
 * A Plus window does not send a 429 with a number; it simply stops answering, possibly halfway through
 * a language. The budget is therefore enforced by us, before the call rather than after the refusal.
 */
class Budget {
  constructor({ maxCalls = Infinity, maxTokens = Infinity } = {}) {
    this.maxCalls = maxCalls;
    this.maxTokens = maxTokens;
    this.calls = 0;
    this.tokens = 0;
    this.tokensIn = 0;
    this.tokensOut = 0;
    this.cost = 0;
  }

  get exhausted() {
    return this.calls >= this.maxCalls || this.tokens >= this.maxTokens;
  }

  /** Records one call. Called after the response: a rejected call still consumed allowance. */
  spend(usage) {
    this.calls += 1;
    this.spendTokens(usage);
  }

  /**
   * Tokens without a call. The queue counts each *attempt* as a call before it is made — a timeout and
   * its retry each cost a message — so the response must add only its tokens, never a second call.
   */
  spendTokens(usage) {
    if (!usage) return;
    this.tokensIn += usage.input || 0;
    this.tokensOut += usage.output || 0;
    this.tokens += usage.totalTokens || ((usage.input || 0) + (usage.output || 0));
    this.cost += usage.cost?.total || 0;
  }

  summary() {
    return {
      calls: this.calls,
      inputTokens: this.tokensIn,
      outputTokens: this.tokensOut,
      totalTokens: this.tokens,
      billedCost: Number(this.cost.toFixed(6)),
    };
  }
}

/** Append one line per call: the only durable record of allowance spent. */
function record(entry) {
  fs.mkdirSync(path.dirname(LEDGER), { recursive: true });
  fs.appendFileSync(LEDGER, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
}

// ---------------------------------------------------------------- allowance lock
/** Is a pid on this host still running? A dead pid cannot be spending allowance. */
function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/**
 * One allowance, one holder.
 *
 * Two judge processes spending the same Plus window is double spend, not concurrency. The earlier lock
 * was wrong in both directions: its 6 h stale window let a pool that ran all day have its *live* lock
 * stolen, and made a hard-killed process block everyone else for 6 h. So the holder proves it is alive
 * by touching the file every `touchMs`, and a file older than `staleMs` is stale even if its pid still
 * exists (a frozen process is not making calls). Ownership is a token, not a pid: a process must never
 * delete a lock somebody else took.
 *
 * Returns `{ file, token, release() }`, or `null` when somebody else holds it.
 */
function acquireLock(file, opts = {}) {
  const staleMs = Number(opts.staleMs || 180_000);
  const touchMs = Number(opts.touchMs || 30_000);
  // A lock on another host cannot have its pid checked here, so it must be far older before it is taken.
  const foreignStaleMs = Number(opts.foreignStaleMs || 30 * 60_000);
  const token = `${os.hostname()}:${process.pid}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`;
  const body = { token, host: os.hostname(), pid: process.pid, judge: opts.judge || null, started: new Date().toISOString() };
  let lost = false;

  const readHeld = () => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  };

  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let i = 0; i < 5; i++) {
    try {
      const fd = fs.openSync(file, 'wx');
      fs.writeSync(fd, JSON.stringify(body));
      fs.closeSync(fd);
      // Confirm ownership immediately: if the file we just created is not ours, somebody stole it in
      // the microseconds between create and read, and two holders is the one outcome this must prevent.
      const check = readHeld();
      if (!check || check.token !== token) return null;
      const timer = setInterval(() => {
        const held = readHeld();
        // Ownership is re-checked on every beat, not just at release: a thief must not be kept alive by
        // the victim's heartbeat.
        if (!held || held.token !== token) {
          if (!lost) { lost = true; if (opts.onLost) opts.onLost({ held }); }
          clearInterval(timer);
          return;
        }
        try { fs.utimesSync(file, new Date(), new Date()); } catch { /* released or vanished */ }
      }, touchMs);
      if (timer.unref) timer.unref();
      return {
        file,
        token,
        get lost() { return lost; },
        release() {
          clearInterval(timer);
          const held = readHeld();
          // Only the owner may remove it: after a steal, the old process must not delete the new lock.
          if (held && held.token === token) { try { fs.unlinkSync(file); } catch { /* already gone */ } }
        },
      };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let age = Infinity;
      let held = null;
      try { age = Date.now() - fs.statSync(file).mtimeMs; held = readHeld(); } catch { continue; }
      const sameHost = Boolean(held) && held.host === os.hostname();
      const alive = sameHost && pidAlive(Number(held.pid));
      // A live local holder is never stale, whatever the clock says: a forwarded mtime after an NTP
      // jump must not hand a spending process's lock to a second one.
      // A dead local pid holds nothing. Waiting out the full heartbeat window after a crash is what made
      // a killed run look like a live one and cost a pilot relaunch; a live pid is still never stale.
      const stale = sameHost
        ? (!alive || age > staleMs)
        : age > foreignStaleMs;
      if (sameHost && held && !alive && age <= staleMs) {
        console.error(`taking ${path.basename(file)} from a dead pid ${held.pid}`);
      }
      if (!stale) return null;
      // The steal itself must be atomic. Renaming the stale file is: exactly one contender succeeds,
      // and the one that loses sees ENOENT and loops back to `wx` instead of deleting a fresh lock.
      const graveyard = `${file}.stale.${process.pid}.${Date.now()}`;
      try { fs.renameSync(file, graveyard); } catch { continue; }
      try { fs.unlinkSync(graveyard); } catch { /* advisory */ }
    }
  }
  return null;
}

/** 0-10 integer, or null when the model did not answer the question. */
function confidence(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 10) return null;
  return Math.round(n);
}

/** The policy file: the number that decides when a defect count becomes a knockout. */
function loadPolicy(file = null, opts = {}) {
  const target = file || path.join(ROOT, 'eval', 'judge_policy.json');
  const defaults = { critical_defect_threshold: 1, note: 'default, no policy file found' };
  try {
    const parsed = JSON.parse(fs.readFileSync(target, 'utf8'));
    const threshold = Number(parsed.critical_defect_threshold);
    if (!Number.isFinite(threshold) || threshold < 0) {
      if (opts.strict) throw new Error(`critical_defect_threshold is not a number in ${target}`);
      return defaults;
    }
    return { ...parsed, critical_defect_threshold: threshold, policy_file: target };
  } catch (e) {
    // A judge run must not silently fall back to invented defaults: the verdict would claim a policy
    // nobody wrote. Scripts that only read verdicts may fall back.
    if (opts.strict) throw new Error(`cannot load judge policy ${target}: ${e.message}`);
    return defaults;
  }
}

const SEVERITIES = ['critical', 'major', 'minor'];

/**
 * A defect class the analysis can group by.
 *
 * `kind` is free text (40 chars, model-authored), so "majors that are plural complaints" was not a
 * computable question. This maps the reported wording onto a small vocabulary; it is a classification
 * of what was said, not a new judgement.
 */
function kindClass(kind, note) {
  // The note is free prose written to explain a defect, and it often *names things that are fine*
  // ("the bold tags are preserved, but the text is Kazakh"). Reading it here classified 41% of language
  // defects as markup defects. Only the model's own `kind` label is evidence; the note is a fallback for
  // verdicts that have no kind at all.
  const fromKind = classifyKindText(kind);
  if (fromKind) return fromKind;
  return classifyKindText(note) || 'other';
}

function classifyKindText(text) {
  const s = String(text || '').toLowerCase();
  if (!s.trim()) return null;
  if (/plural|singular|agreement|numerus|count form/.test(s)) return 'plural_agreement';
  if (/commentary|explain|prose|reasoning|transcript|think|meta-?text|instruction/.test(s)) return 'commentary';
  if (/wrong language|language mismatch|untranslated|not in the target|english source|left in english/.test(s)) return 'language';
  if (/truncat|incomplete|cut off|missing end/.test(s)) return 'truncation';
  if (/placeholder|markup|format token|tag|escape|currency|percent|html|<|%s|%d/.test(s)) return 'placeholder_or_markup';
  return 'other';
}

/**
 * Count the defects and let the policy - not the model - decide about knockout.
 *
 * The judge is good at naming what is wrong with a row and bad at deciding what that means for a
 * whole cell: it averaged one full reasoning-transcript row away to a GOOD. So it reports defects,
 * this counts them, and the threshold lives in eval/judge_policy.json where it can be read, argued
 * with and versioned instead of being buried in a prompt.
 */
function applyDefectPolicy(verdict, defects, policy, rowCount = null) {
  const threshold = Number(policy?.critical_defect_threshold ?? 1);
  const reported = (Array.isArray(defects) ? defects : [])
    .filter(d => d && typeof d === 'object')
    .map(d => {
      const rawSeverity = typeof d.severity === 'string' ? d.severity.trim().toLowerCase() : String(d.severity);
      const row = Number.isInteger(d.row) ? d.row : null;
      const kind = typeof d.kind === 'string' ? d.kind.slice(0, 40) : null;
      const note = typeof d.note === 'string' ? d.note.replace(/\s+/g, ' ').slice(0, 200) : null;
      return {
        // A row outside the corpus cannot be shown to anyone and cannot be fixed; it is a reporting
        // artefact, so it is recorded as unrowable rather than as a defect on a real string.
        row: row !== null && rowCount !== null && (row < 1 || row > rowCount) ? null : row,
        row_out_of_range: row !== null && rowCount !== null && (row < 1 || row > rowCount) ? row : undefined,
        severity: SEVERITIES.includes(rawSeverity) ? rawSeverity : 'major',
        severity_raw: rawSeverity,
        kind,
        kind_class: kindClass(kind, note),
        note,
      };
    });

  // The judge and the deterministic verifier can report the same broken row, and did: rows 29 and 43
  // were counted twice each, so two broken strings read as four. A defect is a defect on a row, no
  // matter how many checks noticed it.
  // One row is one defect. Keying on `row:severity` counted a row twice whenever the judge and the
  // deterministic verifier disagreed about severity — 64 rows across 52 cells, which inflated major 952
  // and minor 605. The highest severity wins; the losing report is kept as evidence, not as a second defect.
  const RANK = { critical: 3, major: 2, minor: 1 };
  const byRow = new Map();
  const unrowed = [];
  for (const d of reported) {
    if (d.row === null) { unrowed.push(d); continue; }
    const existing = byRow.get(d.row);
    if (!existing) { byRow.set(d.row, { ...d, severities_reported: [d.severity] }); continue; }
    const winner = RANK[d.severity] > RANK[existing.severity] ? d : existing;
    const loser = winner === d ? existing : d;
    const notes = [winner.note, loser.note].filter(Boolean);
    const severities = [...new Set([...(existing.severities_reported || [existing.severity]), d.severity])];
    byRow.set(d.row, {
      ...winner,
      // The verifier's kind is the fact that matters for a placeholder or markup break.
      kind: winner.kind === 'placeholder_or_markup' || loser.kind === 'placeholder_or_markup' ? 'placeholder_or_markup' : winner.kind,
      kind_class: kindClass(
        winner.kind === 'placeholder_or_markup' || loser.kind === 'placeholder_or_markup' ? 'placeholder_or_markup' : winner.kind,
        null,
      ),
      note: [...new Set(notes)].join('; ').slice(0, 300),
      severities_reported: severities.length > 1 ? severities : undefined,
    });
  }
  const clean = [...byRow.values(), ...unrowed].sort((a, b) => (a.row ?? 1e9) - (b.row ?? 1e9));

  const counts = { critical: 0, major: 0, minor: 0 };
  for (const d of clean) counts[d.severity] += 1;

  verdict.defects = clean;
  verdict.defect_counts = counts;

  // Arithmetic belongs to the harness. The model was asked to compute these, which made a rounding slip
  // look like a data problem downstream; its numbers are kept for audit, the stored ones are ours.
  const s = verdict.scores || {};
  const lex = Number(s.lexical_ui_naturalness), gram = Number(s.grammar_morphology);
  const script = Number(s.script_fidelity), ph = Number(s.placeholder_markup_integrity);
  if ([lex, gram, script, ph].every(n => Number.isFinite(n))) {
    verdict.scores_model_reported = {
      pure_linguistic_score: verdict.pure_linguistic_score ?? null,
      overall_score: verdict.overall_score ?? null,
    };
    verdict.pure_linguistic_score = Math.round((0.55 * lex + 0.45 * gram) * 100) / 100;
    verdict.overall_score = Math.round((0.35 * ph + 0.25 * lex + 0.25 * gram + 0.15 * script) * 100) / 100;
  }
  verdict.knockout_policy = {
    critical_defect_threshold: threshold,
    updated: policy?.updated || null,
  };
  verdict.knockout_triggered = counts.critical >= threshold && threshold > 0;
  if (verdict.knockout_triggered) {
    const rows = clean.filter(d => d.severity === 'critical').map(d => d.row).filter(r => r !== null);
    verdict.knockout_reason = `${counts.critical} critical defect(s)${rows.length ? ` on row(s) ${rows.join(', ')}` : ''} (threshold ${threshold})`;
    // The model's own tier suggestion is the average speaking; a knockout overrides it.
    if (verdict.tier !== 'NOT_RECOMMENDED') verdict.tier_suggestion = verdict.tier;
    verdict.tier = 'NOT_RECOMMENDED';
  }
  return verdict;
}

/**
 * How much a deterministic finding weighs, decided by the policy file rather than by whichever check
 * fired. A verifier reports facts; the weight is a judgement call that belongs in data.
 */
function severityForSlotIssue(issueType, policy) {
  const map = policy?.slot_issue_severity || {};
  const chosen = map[String(issueType)];
  return SEVERITIES.includes(chosen) ? chosen : 'critical';
}

module.exports = {
  DEFAULTS,
  ERROR_KINDS,
  TERMINAL_KINDS,
  LEDGER,
  Budget,
  acquireLock,
  applyDefectPolicy,
  ask,
  classifyError,
  confidence,
  confidenceBlock,
  config,
  extractJson,
  kindClass,
  loadPolicy,
  pidAlive,
  severityForSlotIssue,
  record,
};
