# conduit bench

The request-path benchmark of [`examples/conduit`](../../../examples/conduit) (set `APP_DIR` to
point elsewhere, and pass the same `APP_DIR` to `cpu-profile.mjs` / `heap-profile.mjs` so
the app's frames fold into `app/`) and of the challenge's Rails submission (`APP=rails`).

`run.sh` is the slim profile harness (RFC 0241). It first runs the challenge's `test/test.sh` on a
fresh seed copy, then a k6 warm-up, then the measured `$CHALLENGE_DIR/bench/load.js` run. It writes `record.json`,
`report.md`, the k6 summary, GC logs and any profiles to `$OUT`.

**Rig shape.** The server runs alone on CPU 0 with 2 GB, in a systemd unit (`AllowedCPUs=0`,
`MemoryMax=2G`, `LimitNOFILE=65536`). k6 runs on the other CPUs. CPU per request is the unit's
`cpu.stat` `usage_usec` over the measured run, divided by k6's request count. The harness needs `sudo`
for `systemd-run`; without it the server is pinned with `taskset` and CPU and memory are not reported.
The runs behind RFC 0271 used a 4-vCPU machine, one physical core for the server (CPU 0 and its
hyperthread sibling kept idle) and 4,000 users. Compare figures only within one boot: the same build's
CPU per request varied by about 20% from one boot to the next.

Each pass is one command:

```bash
export CHALLENGE_DIR=~/tdsc VUS=4000 DURATION=3m RAMP_UP=20s
OUT=/tmp/plain bash scripts/bench/conduit/run.sh                    # plain pass: the results table
OUT=/tmp/cpu PASS=cpu bash scripts/bench/conduit/run.sh             # + CPU by package and top self-time functions
OUT=/tmp/alloc PASS=alloc bash scripts/bench/conduit/run.sh         # + bytes per request by package and function
OUT=/tmp/rails APP=rails bash scripts/bench/conduit/run.sh          # the challenge's Rails submission, plain pass
```

A warm-up that crosses the challenge's k6 thresholds is ignored. If the measured run crosses them, the
record says `"thresholds_ok": false` and the report says so, and `run.sh` still writes both, then exits
with k6's status (99), so the daily `perf.yml` job goes red on a breach.

`PASS=cpu` profiles with `--cpu-prof`. `PASS=alloc` loads `alloc-hook.mjs`, which samples
allocations from just before the measured run to just after it (`SIGUSR2` / `SIGWINCH`). The report is
`$OUT/report.md`. For a closer look at one profile:

```bash
node scripts/bench/conduit/cpu-profile.mjs /tmp/cpu/prof pkg                    # self time by package
node scripts/bench/conduit/cpu-profile.mjs /tmp/cpu/prof incl 40                # inclusive time by function
node scripts/bench/conduit/cpu-profile.mjs /tmp/cpu/prof under 30 sql            # what runs below a function
node scripts/bench/conduit/cpu-profile.mjs /tmp/cpu/prof callers 20 rbObjClone   # who calls a function
node scripts/bench/conduit/cpu-profile.mjs /tmp/cpu/prof attribute 30 ruby-compat
node scripts/bench/conduit/heap-profile.mjs /tmp/alloc/prof "$(jq .http_reqs /tmp/alloc/record.json)" incl 40
```

Given a directory, `cpu-profile.mjs` picks the server's profile. `--cpu-prof` also writes one for the
`trails server` launcher, which is almost all `node:internal`.

## Worker memory and the cluster master (2026-12-04)

Measured locally with `ab` against a synthetic seed (300,000 posts, 40 MB database), the server pinned
to one CPU, CPU read from `/proc/<pid>/stat` per process, memory from `process.memoryUsage()`,
`v8.getHeapSpaceStatistics()` and `/proc/self/status` on `SIGUSR2` after a forced full GC. Figures
are one run each; treat CPU as good to about ±3%.

**One worker's RSS** (single mode, 1,000 keep-alive connections, `--max-semi-space-size=32`):

| Contributor                                         | MB   |
| --------------------------------------------------- | ---- |
| Peak RSS (`VmHWM`)                                  | ~700 |
| Live JS heap after a full GC (`heapUsed`)           | 103  |
| JS heap used before that GC                         | 434  |
| `old_space` reserved                                | 181  |
| `new_space` reserved (two semi-spaces)              | 64   |
| code + trusted + large-object spaces                | 35   |
| `external` / `arrayBuffers`                         | 11/2 |
| file-backed RSS (`RssFile`, mmap'd db + binaries)   | 72   |
| SQLite page cache: one connection, `cache_size` cap | ≤64  |

The live heap is about 100 MB. The rest is V8 letting garbage accumulate in old space between major
GCs, the new-space reservation, and anonymous native memory outside the V8 heap (RSS not returned
after the GC shrinks the heap, malloc, socket buffers) that these counters do not separate.

**`--max-semi-space-size`** (single mode, keep-alive):

| Semi-space | CPU per request (c=200 / c=1000) | Peak RSS (c=200 / c=1000) | `new_space` |
| ---------- | -------------------------------- | ------------------------- | ----------- |
| 16         | 1,574 / 1,321 us                 | 630 / 651 MB              | 32 MB       |
| 32         | 1,326 / 1,311 us                 | 651 / 703 MB              | 64 MB       |
| 64         | 1,312 / 1,298 us                 | 736 / 764 MB              | 128 MB      |

32 is within 1% of 64 on CPU and holds 64 MB less new space, so `examples/conduit/start.sh` uses 32.

**The cluster master.** With keep-alive connections the master costs nothing per request and one
worker matches single mode. Without keep-alive, under `node:cluster`'s default `SCHED_RR` the master
accepted every connection and passed it to the worker over IPC:

| c=200, no keep-alive    | Master | Worker   | Total    |
| ----------------------- | ------ | -------- | -------- |
| single                  | –      | 1,441 us | 1,441 us |
| cluster, 1 worker, RR   | 118 us | 1,510 us | 1,628 us |
| cluster, 1 worker, NONE | 0 us   | 1,433 us | 1,433 us |
| single (same boot)      | –      | 1,428 us | 1,428 us |

`rbClusterFork` now sets `SCHED_NONE`, so workers accept on the shared listening socket, as a Ruby
`fork` child accepts on the descriptor it inherited. Four workers on four CPUs stayed balanced:
421–424 us per request each without keep-alive, 376–382 us with it.
