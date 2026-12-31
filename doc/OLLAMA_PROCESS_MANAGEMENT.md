# Local Ollama Process Management

LocalizePipe can start an already-installed local Ollama daemon when a user-initiated operation
needs it, and can stop a daemon that LocalizePipe itself started. It never installs Ollama, never
downloads models as part of process management, and never stops or signals a daemon that LocalizePipe
did not start.

## What is managed

Process management applies only to literal loopback HTTP endpoints with an explicit port:

- `http://127.0.0.1:<port>` (bind host `127.0.0.1`)
- `http://[::1]:<port>` (bind host `::1`)

`localhost`, other hostnames, `https`, wildcard bind addresses, credentials and query strings are
not managed. They remain usable as ordinary Ollama endpoints, but LocalizePipe does not start or stop
a process for them. Process-management failure and status messages redact credentials and
query/fragment values (shown as `[redacted]`); the editable URL field itself still shows what the
user entered.

## Settings (Advanced ▸ Connection)

Three controls are stored in `localizepipe.xml`:

| Control | Default | Behaviour |
| --- | --- | --- |
| Start installed Ollama automatically when needed | off | Opt-in. When enabled, user-initiated operations listed below may start an installed local daemon. Passive refreshes and window opens never start it. |
| Ollama executable (optional) | blank | Absolute path to an installed Ollama executable. Blank means auto-detect from `PATH` and standard install locations. Surrounding quotes and `.cmd`/`.bat` wrappers on Windows are rejected with an actionable message. |
| Stop LocalizePipe-started Ollama when the IDE exits | on | On IDE exit, stops only a process whose live handle is owned by this IDE session. External daemons are never touched. |

**Start Ollama** and **Stop Ollama** use the URL and executable path currently shown in Settings
without requiring Apply. **Start** is enabled for a managed local URL when no process owned on that
displayed endpoint is busy or answering; **Stop** is enabled whenever an owned process is alive, even
if the configured endpoint was later changed (the status line shows the owned process's endpoint).
An owned process is not lost when the endpoint changes. Starting for a different local endpoint
replaces the previously owned process.

The status line distinguishes remote/unmanaged endpoints, stopped/not-running, checking, starting,
external daemon answering, owned running with its endpoint, stopping, actionable errors, and a
missing executable. Missing-executable errors remain actionable by keeping Start available and
showing install guidance.

## Starting and stopping

1. LocalizePipe checks whether the endpoint already answers. An endpoint answering as Ollama is
   reported as an external daemon and is never spawned over or stopped; a listener that accepts
   connections but does not answer as Ollama is reported as unrecognized and nothing is started.
2. Only a refused connection is eligible to spawn. LocalizePipe locates an installed executable
   (configured path first, then platform standard locations/PATH), starts it directly (no shell
   wrapper) with `OLLAMA_HOST` bound to the same loopback host and port, and waits for the endpoint
   to answer `/api/version`.
3. Ownership exists only through the live process handle held by the application-level service for
   this IDE session. LocalizePipe never writes or adopts PID files and never looks up an arbitrary
   Ollama process by name.
4. Stop terminates the owned process and its descendant tree (graceful termination first, then
   bounded force-kill). External daemons are never signalled.

User-initiated operations that may auto-start when the setting is enabled: tool-window translation
preflight, Settings **Test** button, model download, model **Remove** before deletion, and onboarding
target check/verify/download. Cancelling a caller waiting for a background start
returns cancellation to that caller while the start job may finish in the background; an explicit
**Stop** cancels/kills an in-progress start and any owned tree. Dispose during a start cleans up the
spawned tree; an already-owned running process is stopped on dispose only when stop-on-exit is on.

## Onboarding

The setup wizard offers **Start Ollama automatically when LocalizePipe needs it** under the Local
choice (disabled with an explanatory note for non-local endpoints). The choice is committed only
when leaving the page via Continue. On the Prerequisites page, **Start Ollama** is shown when a local
endpoint does not answer at all, including when the executable cannot be found (clicking it reports
the actionable not-found error while install guidance remains visible). An older answering daemon
shows update guidance instead and hides Start.

A startup auto-opened wizard suppresses auto-start on its initial page entry only; an explicit
**Check again**, **Start Ollama**, **Verify**, or user-initiated navigation from **Finish setup**
allows auto-start normally. While auto-start runs the status shows `Starting Ollama…`.

## Exit and crash behaviour

On clean IDE exit, the service reads the stop-on-exit setting directly (with a policy cached at
process start as fallback). If enabled, an owned process tree is terminated with bounded waits. If
disabled, the owned handle is released without killing the process. A daemon from a previous IDE
session is by definition external to the new session: LocalizePipe will not adopt or stop it. A
crash or force-kill of the IDE can therefore leave a previously owned Ollama process running; it is
shown as an external daemon on the next session and must be stopped through the normal Ollama app or
OS tools.

## Platform notes and residual risks

- Windows task verification includes real local Ollama (`0.40.7`) process/HTTP checks.
- macOS and Linux process execution paths are implemented (standard install paths, app bundle path)
  and covered by unit tests and shell-process/CI checks where available; macOS real smoke remains
  unverified and is a residual risk.
- Product flows that need a supported version (onboarding answering check, model downloads) require
  Ollama `0.35.0` or newer and show update guidance for older daemons. Process management itself
  reuses or starts an installed Ollama regardless of version and reports the version that answers.
