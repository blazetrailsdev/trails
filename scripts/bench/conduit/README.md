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

**One worker's RSS** (single mode, `--max-semi-space-size=32`, after a forced full GC; this host's
hard descriptor limit is 4,096, so 3,900 keep-alive sockets stand in for 4,000 users):

| Contributor                          | 1,000 sockets | 3,900 sockets | Disposition                                                                                                |
| ------------------------------------ | ------------- | ------------- | ---------------------------------------------------------------------------------------------------------- |
| Peak RSS (`VmHWM`)                   | 704           | 954           |                                                                                                            |
| Anonymous RSS (`RssAnon`)            | 622           | 905           |                                                                                                            |
| `heapTotal`                          | 280           | 264           |                                                                                                            |
| `heapUsed` before the GC             | 434           | 474           | old-space garbage; allocation per request cut 5.3% (trails#11148), old-space caps rejected (p95 +199–278%) |
| `heapUsed` after the GC (live heap)  | 103           | 103           | the application's loaded code and objects; flat with sockets                                               |
| `old_space` / `new_space` reserved   | 181 / 64      | 167 / 64      | new space reduced from 128 by the semi-space change below                                                  |
| code + trusted + large-object spaces | 35            | 34            |                                                                                                            |
| `external` / `arrayBuffers`          | 11 / 2        | 11 / 2        |                                                                                                            |
| Anonymous RSS outside `heapTotal`    | ~340          | ~640          | `conduit-worker-anonymous-rss-outside-v8-heap`                                                             |
| File-backed RSS (`RssFile`)          | 72            | 72            | mmap'd db and binaries: shared, reclaimable, not anonymous                                                 |
| SQLite page cache (one connection)   | ≤40           | ≤40           | `conduit-sqlite-page-cache-size-measured`                                                                  |

Capping old space was measured against the uncapped worker on the paired rig (3 rounds). `--max-old-space-size=256` gave CPU +3.12%, p95 +278%, p99 +12.8%, anonymous RSS −8.59%. `=384` gave CPU +1.82%, p95 +199%, p99 +6.38%, anonymous RSS −8.01%. Each cap saves about 25 MB at the cost of triple the p95, so `start.sh` stays uncapped. The remaining lever is allocating fewer bytes per request (trails#11148: −5.3%).

The anonymous memory outside the V8 heap grows by about 100 KB per open socket (622 to 905 MB from
1,000 to 3,900 sockets, with the heap flat), so at 4,000 users it is the largest contributor.
better-sqlite3 exposes no `sqlite3_db_status`, so the page cache's used size is bounded by the 40 MB
database here and by the 64 MiB `cache_size` cap on the challenge seed. An A/B with
`cache_size: -2000` at 3,900 sockets was inside run-to-run noise.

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

The Node child-process adapter now sets `SCHED_NONE` at its first cluster fork, unless
`NODE_CLUSTER_SCHED_POLICY` is set, so workers accept on the shared listening socket, as a Ruby
`fork` child accepts on the descriptor it inherited. `NODE_CLUSTER_SCHED_POLICY=rr` restores the
hand-off. Other child-process calls (`system`, `IO.popen`) leave `node:cluster` alone.

Balance, four workers on four CPUs, 400 connections, CPU-seconds each worker used over the same hold
(each run took ~16-17 s of wall time per CPU, so a starved worker would show near 0):

| Run                         | Worker 1 | Worker 2 | Worker 3 | Worker 4 | Total req/s |
| --------------------------- | -------- | -------- | -------- | -------- | ----------- |
| `SCHED_NONE`, no keep-alive | 16.96 s  | 16.91 s  | 16.84 s  | 16.92 s  | 2,347       |
| `SCHED_NONE`, keep-alive    | 15.13 s  | 15.24 s  | 15.05 s  | 15.26 s  | 2,606       |

Every worker was saturated, which shows none was left idle; it does not rule out an uneven split
of connections under a load that does not saturate them all.

At 3,900 keep-alive sockets on one worker the master used 1 tick (10 ms) of CPU over about 45,000
requests: heartbeats and IPC cost nothing measurable. So the 11 master CPU-seconds the story
recorded under k6 come from connection churn reaching the round-robin hand-off, which is the cost
removed here. A `--cpu-prof` of the master is not taken: `trails server` `exec`s the master, `execve(2)` keeps
the profiler's `ITIMER_PROF` running (`setitimer(2)`: "timers are preserved across execve"), and the
new image's default `SIGPROF` action terminates it before V8 installs its handler. So the cost is
attributed by switching the policy, not by a profile. The same run surfaced a saturated worker missing its 60 s check-in and being killed
while still serving: `cluster-worker-heartbeat-starves-under-saturation`.
