# judge_pool — the control surface, and how to rehearse it

`judge_pool.js` judges a stack of cells with a pool of workers whose size moves while it runs.

```
+        one more judge, now (up to 20; --fork-cap changes it)
-        retire one; it finishes the cell it holds, then exits
0        retire all; workers leave as their call returns
q        same as 0, then quit when nothing is in flight
```

Nothing is ever interrupted mid-call. That is the whole point of the pool: a full calling prompt and
its answer are never thrown away because the operator changed their mind.

Every command below runs with `--simulate`, contacts **no provider** and spends **no allowance**.
Simulated verdicts go to `eval/runs/<run>/sim_verdicts/`, so a rehearsal can never be mistaken for data.

---

## 1. Rehearse the keys in a window (visible, closes itself)

```bash
start "LocalizePipe judge pool (sim)" cmd.exe /c "eval\scripts\run_judge_console_sim.bat --no-pause"
```

The panel stays in one place and redraws; press `+` and watch `requested / ceiling / effective / live`
move, `-` and watch the worker that will leave after its call, `0` and watch the pool unwind.

## 2. Rehearse the keys without a terminal (frames and exit code)

```bash
node eval/scripts/judge_pool.js --run=regen-2026-12-01 --simulate --no-ansi \
  --console --console-frame-dump=eval/runs/regen-2026-12-01/frames.txt \
  --tasks=40 --workers=2 --task-ms-min=700 --task-ms-max=900 \
  --key-script=+,+,-,0
```

`--key-script` feeds the same `applyKey` the keyboard uses, so what it proves is what the keys do.
The exit code is in `eval/runs/<run>/judge_pool_exit.json`.

## 3. Prove the whole surface (21 assertions, no provider)

```bash
node eval/scripts/check_judge_pool_console.js
```

Asserts the frame contents, the exit codes, that `-` names its leaving worker without killing anything,
that a simulated run adds no ledger line, and that a simulated run never takes the real allowance lock.

## 4. Schedule the shape of a run

```bash
node eval/scripts/judge_pool.js --run=regen-2026-12-01 --simulate \
  --tasks=120 --workers=2 --schedule=5:6,20:3,45:0 --seconds=60
```

## 5. The real thing (this spends the allowance)

```bash
start "LocalizePipe judge pool" cmd.exe /c "eval\scripts\run_judge_console_live.bat --no-pause --workers=2"
```

---

## What the numbers mean

| field | meaning |
| --- | --- |
| `requested` | what you asked for with the keys |
| `ceiling` | the pool's own limit, lowered when the provider pushes back; `-` means unlimited |
| `effective` | `min(requested, ceiling)` — what is actually running |
| `dispatches` | every provider message sent for a cell, including failures. Bounds **spend** |
| `judged` | attempts that produced something to read (a verdict, or unusable output to retry). Bounds **retrying** |
| `blocked` | cells that exhausted both counters. Never retried for the same input again |

A cell is blocked when `judged ≥ --max-attempts` **and** `dispatches ≥ --max-dispatches`. A
re-translation changes the input's sha256, so it starts from zero: `eval/reports/judge_attempts.json` is
keyed `family/tag@sha12`. `--unblock=<family>/<tag>` releases one deliberately and writes an audit line.

## Errors are classified, not blanket-retried

| class | what it means | what the pool does |
| --- | --- | --- |
| `content` | an answer arrived and was unusable | the only class that consumes `judged` and retries the cell |
| `timeout` | our own clock killed the call | no `judged` charge, backoff, requeue |
| `transport` | process or socket failed before an answer | no `judged` charge, backoff, requeue |
| `throttle` | rate limited | lower the ceiling, back off, requeue |
| `auth` | credentials rejected | stop the pool now, exit 4 |
| `window` | the subscription window is spent | stop the pool now, exit 4 |

Three consecutive `timeout`/`transport`, or three `throttle`s, stop the pool. Halving concurrency cannot
fix a window that has stopped answering.

## Exit codes

| code | meaning |
| --- | --- |
| 0 | stack empty, every worker exited |
| 2 | cells exhausted their judgement attempts, or were blocked |
| 3 | stopped (or `0`) with work left |
| 4 | stopped by provider pressure — the reason is in the exit file |
| 5 | from `check_verdict_coverage.js`: blocked cells present and not allowed |

`--tasks=N` runs a slice on purpose, so it returns 3 (work left unconsidered) unless you also pass
`--allow-partial`. That is deliberate: a 16-cell smoke must not look like a finished 920-cell run.

## Files

| file | purpose |
| --- | --- |
| `eval/runs/<run>/judge_pool.state.json` | what the pool believes, written at most every 250 ms. A simulation writes under `eval/runs/<run>-sim/` so it can never overwrite a live run's outcome |
| `eval/runs/<run>/judge_pool.control.json` | `{requested}` — operator intent, nothing else |
| `eval/runs/<run>/judge_pool_exit.json` | exit code, reason, counters, spend |
| `eval/runs/<run>/blocked.json` | this run's blocked cells with their evidence |
| `eval/reports/judge_attempts.json` | lifetime `dispatches`/`judged` per `family/tag@sha12` |
| `eval/reports/judge.lock` | the one allowance holder; heartbeat every 30 s, stale after 3 min |
| `eval/reports/judge_usage.jsonl` | one line per dispatch (`started`, then `ok` or `error`) |

The lock is shared with `judge_cached_cells.js`: two judge processes spending one window is double
spend, not concurrency. A simulation skips the lock because it spends nothing.
