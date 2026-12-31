# Ollama profile — `index-translate:35b` on this laptop

Measured on 2026-12-01 with Ollama 0.40.7 on this machine. Everything below is a measurement, not a
rule of thumb: the numbers come from `.pi/scripts/bench_35b_modes.js`,
`bench_35b_parallel.js` and `bench_35b_mlock.js`, whose raw output is in `.pi/bench_35b_*.json`.

## The machine decides the answer

| fact | value | consequence |
|---|---|---|
| CPU | Ryzen 7 PRO 7840U, 8 cores / 16 threads (Zen 4, AVX-512) | 8 threads is the sweet spot, see below |
| RAM | 4 × 8 GB DDR5-6400, 30.7 GB visible | one pool, shared with the GPU |
| iGPU | Radeon 780M, **Vulkan only** | ROCm is dropped at startup (`dropped ROCm device — no rocblas support for gfx target`, `gfx1103`), so `OLLAMA_VULKAN=1` is the only GPU path |
| iGPU heap | `Vulkan0 — 16742 MiB total, 15905 MiB free` | **16.3 GiB is the hard ceiling for GPU-resident weights** |
| model | `qwen35moe` 35.5B Q4_K_M, 41 blocks, 256 experts / 8 active | 22.3 GB of weights, ~19.5 GB of it experts |
| runtime | Ollama 0.40.7 → bundled `llama-server.exe` | the flags in `server.log` are the real knobs |

The advertised 780M "1 GB VRAM" in Windows is just the UMA carve-out; the Vulkan heap is carved out
of the same 32 GB the CPU uses. There is no separate GPU memory on this box.

## "All layers on the GPU with the weights pinned in RAM" — built, measured, and slower

This was the requested configuration and it now exists on this box, in two forms. One does not load,
the other loads and loses badly.

**Form A — all layers in device-local VRAM: impossible.** 22.3 GB of weights against a 16.3 GiB
Vulkan heap. `num_gpu 36`, `num_gpu 41` and unset `num_gpu` (auto-fit) all die the same way:
`failed to allocate Vulkan0 buffer of size 947332608` / `unable to allocate Vulkan0 buffer`.
Above ~32 blocks the failures also become non-deterministic (`num_gpu 24` failed with
`ggml_vulkan: Failed to allocate pinned memory` while `num_gpu 28` succeeded minutes later), which a
20-hour batch job cannot tolerate.

**Form B — all layers computed by the GPU, weights in system RAM (zero-copy): works, and is 2.8×
slower.** The bundled llama.cpp can place tensors in `Vulkan_Host` buffers — host-visible memory the
iGPU can compute on. `-ot ...=Vulkan_Host` is *rejected* (`unknown buffer type`; only `CPU` and
`Vulkan0` are selectable), but `--n-cpu-moe N` already does it: with `-ngl 99` it moves the expert
tensors to `Vulkan_Host` and still reports them as offloaded to the GPU. The configuration that
actually loads, after fighting the driver's ~20.4 GB budget for all Vulkan memory:

```
llama-server.exe -m <35b blob> -ngl 99 -ncmoe 41 -nkvo -c 1024 -ub 64 \
  -ot "token_embd.weight=CPU" -ot "output.weight=CPU" \
  -fa on -ctk q8_0 -ctv q8_0 --load-mode none
```

```
load_tensors: offloaded 42/42 layers to GPU
load_tensors:      Vulkan0 model buffer size =   860.05 MiB     (attention, router, shared expert)
load_tensors:  Vulkan_Host model buffer size = 19315.66 MiB     (all 123 expert tensors = 20.03 GB)
llama_kv_cache:        CPU KV buffer size =    10.63 MiB
sched_reserve:    Vulkan0 compute buffer size =   218.75 MiB
```

Measured on that build, same prompts as every other row:

| | decode tok/s | prefill tok/s | string time |
|---|---|---|---|
| **all layers on iGPU, weights in RAM** | **6.7** | **48.7** | ~6.5 s |
| all layers on CPU, weights in RAM (shipped) | 18.6 | 83.9 | 2.6 s |
| layer split 32/41 in device-local VRAM | 14.6 | — | — |

Why it loses: on a unified APU the host-visible buffer *is* the same DDR5, so the GPU buys no
bandwidth, and the iGPU's read path over host-visible memory is far less efficient than eight Zen 4
cores reading the same bytes. 12 RDNA3 CUs at 6.7 tok/s is what that efficiency looks like. The
one thing the GPU is genuinely better at — prompt processing — also lands behind the CPU here
(48.7 vs 83.9 tok/s) as soon as the weights are host-resident.

The mode is also fragile: `Vulkan0` model + `Vulkan_Host` model + compute buffers total ~20.4 GB,
which is the whole budget the driver will hand out, so it only fits with a 1024-token context, an
`-ub 64` compute buffer, KV cache on the CPU and the embedding/output layers pushed back to the CPU.
Remove any one of those and context creation dies on a 65–295 MB allocation.

**Pinning cannot be added on top of either form.** `PARAMETER use_mlock true` is silently dropped by
`ollama create` (a tag created with it reports only `num_gpu/num_thread/num_ctx`, and the runner
still gets `--load-mode none`); `load_mode mlock` is rejected as `unknown parameter`; per-request
`use_mlock` is ignored; and `llama-server.exe --load-mode mlock` fails the lock itself:
`warning: failed to VirtualLock 5411155968-byte buffer … Invalid access to memory location.`
Residency has to be kept by policy instead (see the last section).

Thread count, measured on the shipped placement (3 samples each, run-to-run noise is ±1 tok/s):
4 threads 17.0, 6 threads 18.4, **8 threads 16.5–18.6**, 10 threads 16.6, 12 threads 15.7. 6 and 8 are
indistinguishable; 8 is kept because the tag already carries it and it matches the physical core count.

Even a sliver of offload hurts decode, because each token then crosses the GPU↔CPU boundary 41 times:
8 blocks on the iGPU 9.8 tok/s, 16 blocks 10.7 tok/s (prefill 121 / 131 tok/s), against 17.4 tok/s for
the same run with zero blocks offloaded.

| placement | decode tok/s | prefill tok/s | GPU-resident | model of one 35-in / 40-out string |
|---|---|---|---|---|
| **`num_gpu 0`, 8 threads** | **18.59** | 83.9 | 0 GB | **2.57 s** |
| `num_gpu 0`, 16 threads | 16.00 | 92.7 | 0 GB | 2.88 s |
| `num_gpu 0`, 6 threads | 18.37 | 77.0 | 0 GB | 2.63 s |
| `num_gpu 8` | 9.81 | 121.5 | 4.0 GB | 4.37 s |
| `num_gpu 16` | 10.72 | 130.5 | 8.0 GB | 4.00 s |
| `num_gpu 20` | 11.71 | 134.8 | 10.0 GB | 3.68 s |
| `num_gpu 28` | 13.39 | 158.9 | 14.0 GB | 3.21 s |
| `num_gpu 32` | 14.59 | OOM mid-request | 16.0 GB | — |
| `num_gpu 24`, `36`, `41`, auto | — | — | — | fails to load |
| host-visible weights, all 41 layers on iGPU | 6.7 | 48.7 | ~19.3 GB host + 0.9 GB device | 6.5 s |

The model of the machine is validated by production: it predicts 2.57 s/string, and the live
`regen-2026-12-01` local worker measures 2.68–2.76 s/string on `index-translate:35b-opt`.

The GPU does win on **prefill** (159 vs 84 tok/s, ~1.9×). That only matters for long inputs: at the
~35 prompt tokens of a UI string, prefill is 0.2 s of a 2.6 s request. For a long-document batch,
`num_gpu 28` becomes the right choice — this is the one workload where placement should be flipped.

## The modes that exist on this box

1. **CPU-only over unified RAM** — `num_gpu 0`. Every block stays in RAM and the Zen 4 cores stream
   it. Best decode, no allocation risk, leaves the iGPU completely to the desktop compositor.
   *This is the shipped profile.*
2. **Partial layer split** — `num_gpu N`. First N blocks live in Vulkan buffers, the rest on the CPU.
   Useful only when prefill dominates. Above N≈32 it stops loading reliably.
3. **Auto-fit** — `num_gpu` unset, so `llama.cpp --fit` chooses. It tries for the whole model and
   fails; `LLAMA_ARG_FIT_TARGET` can steer it but cannot create heap that is not there.
4. **MoE expert offload** — `num_gpu 99` plus `--n-cpu-moe N` / `--cpu-moe`: attention and embedding
   on the iGPU, expert matrices in host-visible memory. Only reachable by starting the runner with
   `LLAMA_ARG_N_CPU_MOE` (`.pi/scripts/ollama_probe_server.bat`), because a Modelfile has no such
   parameter. On this build the "CPU" expert tensors actually land in `Vulkan_Host` and are still
   computed by the GPU, which makes this the zero-copy mode of the section above: it loads, and it is
   2.8× slower than the CPU.
5. **Full offload into device-local VRAM** — impossible: 22.3 GB against a 16.3 GiB heap.
6. **Host-visible weight placement** — weights in system RAM, every layer computed by the iGPU. Works
   only at the very edge of the driver's ~20.4 GB Vulkan budget (recipe and numbers above).

## The profile that is set

The tag already carries the winning placement; nothing had to change for placement to be correct:

```
PARAMETER num_gpu    0      # no block on the iGPU: 22.3 GB does not fit a 16.3 GiB heap
PARAMETER num_ctx    2048   # a UI string is ~70 tokens; the model's 262144 is irrelevant here
PARAMETER num_thread 8      # physical cores; 16 threads costs 14% decode on SMT contention
```

Service-wide (`ollama serve`, machine environment), and why:

| variable | value | why |
|---|---|---|
| `OLLAMA_KV_CACHE_TYPE` | `q8_0` | halves KV; free at 2048 ctx, and it is what keeps other families small |
| `OLLAMA_FLASH_ATTENTION` | `1` | required for quantised KV, and faster |
| `OLLAMA_CONTEXT_LENGTH` | `2048` | matches the workload; anything larger only inflates buffers |
| `OLLAMA_NUM_PARALLEL` | `1` | **Ollama refuses parallel slots for this architecture**: `model architecture does not currently support parallel requests architecture=qwen35moe`; it spawns `-np 1` whatever the setting |
| `OLLAMA_MAX_LOADED_MODELS` | `1` | only one 20 GB model fits; a second would swap |
| `OLLAMA_KEEP_ALIVE` | `30m` | a reload costs 38 s; the sweep must not pay that per cell |
| `OLLAMA_VULKAN` / `OLLAMA_IGPU_ENABLE` | `1` / `1` | needed by the 9B/12B/27B families; harmless for a `num_gpu 0` tag |
| `OLLAMA_LOAD_TIMEOUT` | `10m` | 22 GB from disk after a cold cache |

## Pinning: not available, use policy instead

The intent — keep the 21.6 GB resident so a 20-hour sweep never pays a reload — is right, but the
lock is not available on this build (details and error text in the section above). Weights are always
loaded with `--load-mode none`: read into the process, pageable. Residency is kept by policy instead —
`OLLAMA_KEEP_ALIVE=30m`, `OLLAMA_MAX_LOADED_MODELS=1`, one family at a time, and not running a Gradle
build against the same 30.7 GB while a sweep is running.

## The one real speed-up left: slot batching (not reachable through Ollama)

MoE decode reads ~1.8 GB of expert weights per token regardless of batch size, so a second sequence
in the same step should ride along almost free. Measured with `llama-server.exe -np 4` directly
(Ollama cannot be talked into more than one slot for `qwen35moe`):

| concurrent strings | aggregate tok/s | per-request tok/s | strings/h at measured output length |
|---|---|---|---|
| 1 (Ollama's only option) | 10.7 | 18.1 | ~1840 |
| 2 | 13.0 | 14.1 | ~2460 |
| 4 | **15.9** | 9.7 | **~2660** |

That is a **1.45×** throughput win, but it requires bypassing `ollama serve` — `llama-server.exe` on
a local port with `-np 4`, addressed via `/completion` instead of `/api/generate`. It is measured and
reproducible (`.pi/scripts/llama_server_probe.bat`, `bench_35b_parallel.js --api=completion`), and it
is *not* applied: the plugin and the eval runner both speak Ollama's API.

## Reproducing this

```bash
# placement sweep on the installed Ollama (CPU-only, layer splits, auto-fit)
node .pi/scripts/bench_35b_modes.js --preset=plain      # or --preset=threads / --preset=light

# slot batching, only possible outside Ollama's scheduler
.pi\scripts\llama_server_probe.bat np 4 ctx 8192        # visible window, llama-server on :18080
node .pi/scripts/bench_35b_parallel.js --host=http://127.0.0.1:18080 --api=completion --conc=1,2,4

# the requested mode: all layers on the iGPU, weights in system RAM
.pi\scripts\llama_server_probe.bat np 1 ngl 99 ncmoe 41 profile embedcpu ctx 1024 ub 64
node .pi/scripts/bench_35b_parallel.js --host=http://127.0.0.1:18080 --api=completion --conc=1

# what a tag actually carries, and what an override would move
node .pi/scripts/gguf_tensors.js <blob> --pattern="_exps\.weight$"
curl -s localhost:11434/api/show -d '{"model":"index-translate:35b-opt"}'
```

The raw numbers behind every row: `.pi/bench_35b_modes.json`, `bench_35b_threads.json`,
`bench_35b_light.json`, `bench_35b_parallel_p4.json`, `bench_35b_completion_np4.json`,
`bench_35b_hostweights.json`, `bench_35b_mlock.json`.

## Operating notes

* One 35B at a time. Two of them do not fit in 32 GB, and Ollama will spend the reload twice.
* Expect **~2.6 s per UI string** on this box; a 44-string cell is ~2 minutes, a 230-cell family is
  ~7.5 hours.
* Comparing against the GPU host: 0.34 s/string there, so this laptop is the slow worker and should
  keep taking the light end of the queue.
* Re-measure after any Ollama upgrade, driver update or RAM change:
  `node .pi/scripts/bench_35b_modes.js --only=cpu-t8,cpu-t16,split-20,split-28,split-32`
  then `.pi/scripts/bench_35b_parallel.js` against the probe server, then `bench_35b_mlock.js`.
