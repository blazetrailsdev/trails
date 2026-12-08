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

`prof-hooks.mjs` also runs `v8.GCProfiler` in every process `NODE_OPTIONS` reaches, restarting it on
`SIGUSR2` at the start of the measured run. `record.json` reports two fields from it:
`heap_growth_per_scavenge_bytes`, the mean old-space promotion per scavenge, and
`promoted_bytes_per_req`, the old-space growth summed over the run's scavenges divided by its
requests. `--trace-gc` and `--trace-gc-nvp` cannot stand in for them: `trails.js` re-executes
`bin/trails` through `AppLoader.execApp` (`trailties/lib/app-loader.ts`) without node's own flags,
so they log only the launcher's boot. On 2026-12-07 (c7i.4xlarge, main) it was 1.37 MB per
scavenge and 12.3 KB per request at 4,000 users.

The same `SIGUSR2` empties the GC log, so `gc_count`, `gc_busy_pct`, `major_gc_max_ms` and
`major_gc_p50_ms` start at the measured run (in `PASS=alloc` they also take any GC from the
`SIGWINCH` heap-profile write after it). Records in `perf/history.jsonl` and
`perf/release-history.jsonl` whose `trails_sha` predates trails#11260 also count boot and the k6
warm-up: their `gc_count` and `gc_busy_pct` are higher, and their major-GC figures include boot's
collections. Do not read that break in either series as a GC change.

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

## The bench rig (`rig.sh`, `rig-teardown.sh`)

Nothing persists between runs. `rig.sh` creates everything a run needs and deletes it on every
exit path: an ephemeral ssh key pair, a security group admitting ssh from the caller's address
only, and one c7i.4xlarge (eight physical cores) on Ubuntu 24.04 with a 40 GB gp3 root volume
deleted on termination, IMDSv2, as a one-time spot request (`MARKET=on-demand` for on demand).
All of it is tagged `trails-bench-run=$RUN_TAG` (default `$GITHUB_RUN_ID`). The instance's
shutdown behaviour is `terminate`, and user data arms `shutdown -h +120` at boot, so the instance
deletes itself if every other cleanup path fails. The region (`PERF_RIG_REGION` in CI) needs a
default VPC with a subnet that assigns public IPs: `rig.sh` passes no VPC or subnet.

First boot runs `rig/user-data.sh`: it installs k6, builds Ruby and the challenge's Rails
submission, makes the seed, and clones trails as `~/trails-old` and `~/trails-new`, about 20
minutes per run. No AMI is baked, since an AMI and its snapshot would outlive the run.

```bash
OLD_REF=<last release> NEW_REF=main OUT=/tmp/rig bash scripts/bench/conduit/rig.sh
```

`rig-teardown.sh <run tag>` cancels the spot request, terminates and waits for the instance,
deletes the security group and key pair, then fails if any instance, volume, security group, spot
request or key pair with that tag is left. `rig.sh`'s `EXIT` trap and the workflow's `if: always()`
step both run it. To clean up by hand, find the tags and run it for each:

```bash
aws ec2 describe-instances --filters Name=tag-key,Values=trails-bench-run \
  --query 'Reservations[].Instances[].[InstanceId,State.Name,Tags[?Key==`trails-bench-run`].Value|[0]]' --output text
aws ec2 describe-security-groups --filters Name=tag-key,Values=trails-bench-run --query 'SecurityGroups[].[GroupId,GroupName]' --output text
bash scripts/bench/conduit/rig-teardown.sh <run tag>
```

Spot is about a third of the on-demand price. Paired runs are only compared within one boot, so an
interruption costs a rerun, never a wrong answer.

## Paired runs and the release check

Separate boots of the same build swing about 10% in CPU per request. Running
old and new at the same time, on sibling-free cores, and swapping their cores
each round removes most of that: `paired.sh` runs `ROUNDS` such rounds and
`paired.mjs` reports the mean per-metric difference, (new − old) / old.

```sh
OLD_DIR=~/trails-old NEW_DIR=~/trails-new CHALLENGE_DIR=~/tdsc ROUNDS=3 \
  bash scripts/bench/conduit/paired.sh
```

Calibration, 2026-12-04, on the rig (c7i.4xlarge, 4,000 VUs, 3 min):

| run                                | cpu/req | p95    | p99    | peak RSS | anon RSS | alloc/req |
| ---------------------------------- | ------- | ------ | ------ | -------- | -------- | --------- |
| A/A, 10 rounds, mean               | −0.08%  | +0.06% | +2.12% | −0.20%   | −0.48%   |           |
| A/A, 10 rounds, worst single round | ±0.94%  | ±10%   | ±10%   | ±3%      | ±3%      |           |
| alloc A/A (`PASS=alloc`), 3 rounds | −0.70%  | −12.5% | −8.6%  | −1.8%    | −1.9%    | −0.93%    |
| alloc A/A, hosted runner, 2 rounds | ±12%    | ±13%   | ±27%   | ±1.2%    | ±40%     | ±1.4%     |

So the defaults are: CPU per request fails above +1.5%, bytes allocated per
request fail above +3%, p95 and p99 warn above 15%, RSS warns above 5%. `run.sh` samples
the worker's `smaps_rollup` at `DURATION/2` into the measured run, under load; the
one-off tables below were taken 150 s in. Each is
overridable (`MAX_CPU_PCT`, `MAX_ALLOC_PCT`, `WARN_P95_PCT`, `WARN_P99_PCT`,
`WARN_RSS_PCT`).

`.github/workflows/release-perf.yml` runs on every `v*` tag (and by hand),
pairing the tag with the tag before it:

- `alloc`, on a hosted runner at no AWS cost: four alternating runs at 200 VUs
  with the allocation profiler, failing on `alloc_bytes_per_req` only, since a
  shared runner's CPU timing is too noisy to gate on.
- `rig`, only when `vars.PERF_RIG_REGION` is set: creates a fresh rig, runs
  `rig.sh` (3 paired rounds), copies the results back and deletes the rig.
  About 45 minutes of c7i.4xlarge spot time including setup, roughly $0.20 per
  release, and nothing stored between releases.

The daily `perf.yml` runs on a hosted runner and costs nothing in AWS; its
only cost is runner minutes, so there is no saving in moving it to weekly.

### Measured settings (RFC 0271)

| setting                               | against       | cpu/req    | p95      | p99     | anon RSS | decision              |
| ------------------------------------- | ------------- | ---------- | -------- | ------- | -------- | --------------------- |
| `cache_size` −2000                    | −65536        | −0.35%     | −1.04%   | −2.05%  | +0.26%   | keep 64 MiB           |
| `cache_size` −16384                   | −65536        | −0.16%     | +2.13%   | +2.98%  | +0.13%   | keep 64 MiB           |
| `--max-old-space-size=256`            | uncapped      | +3.12%     | +278%    | +12.8%  | −8.59%   | keep uncapped         |
| `--max-old-space-size=384`            | uncapped      | +1.82%     | +199%    | +6.38%  | −8.01%   | keep uncapped         |
| `--max-semi-space-size=16` (2 passes) | 32            | +0.6/+1.0% | −16/+11% | +2/+25% | −9.0%    | not set: p99 unstable |
| `--max-semi-space-size=64` (2 passes) | 32            | −1.7/−1.2% | +34/+2%  | −4/−29% | +21%     | not set: +20% memory  |
| `--optimize-for-size`                 | none          | −0.04%     | −2.13%   | −1.25%  | −1.34%   | no effect             |
| `--max-heap-size=512`                 | none          | +2.00%     | +149%    | +9.28%  | −8.02%   | fails the CPU gate    |
| `MALLOC_ARENA_MAX=2`                  | glibc default | −0.01%     | +0.32%   | +0.89%  | −5.07%   | set in `start.sh`     |

The runs used the challenge seed, a 238 MB `feed.db` (60,838 pages of 4 KiB), so the 64 MiB cap is reached. It moves nothing because conduit also sets `mmap_size` to 512 MiB: SQLite reads every page through the memory map, and the page cache holds only what it must copy, so its size is not on the request path.
Capping old space trades ~25 MB for mark-compacts under load that triple p95. No V8 heap flag gives back memory without costing tail latency, so the lever for old-space headroom is fewer bytes allocated per request, not a heap setting.
Limiting glibc to two malloc arenas returns ~17 MB of anonymous memory at no
measured cost.

Rails against trails, alone on core 0, same boot: CPU per request 1193 µs
against 1185 µs, p95 5.85 ms against 7.60 ms, p99 24.2 ms against 69.8 ms,
peak RSS 257 MB against 371 MB. The p99 gap is the request graph being
promoted by scavenges; it is tracked as `request-graph-outlives-a-scavenge-interval`.

### Where the worker's anonymous memory goes (story 2)

`/proc/<pid>/smaps` of the worker 150 s into a 4,000-VU run, anonymous resident
memory grouped by mapping:

| part                                      | glibc default | `MALLOC_ARENA_MAX=2` |
| ----------------------------------------- | ------------- | -------------------- |
| V8 heap pages (256 KiB mappings)          | 137.9 MB      | 127.1 MB             |
| glibc thread arenas (≤ 16 MiB mappings)   | 27.2 MB       | 11.8 MB              |
| glibc main arena (`[heap]`)               | 22.6 MB       | 30.7 MB              |
| V8 code range and other large mappings    | 6.7 MB        | 6.6 MB               |
| small anonymous mappings (≤ 1 MiB)        | 7.2 MB        | 6.3 MB               |
| file-backed: the `node` binary, libraries | 66.7 MB       | 66.7 MB              |

The only part over 50 MB is the V8 heap itself, which is the promoted request
graph (`request-graph-outlives-a-scavenge-interval`). Native allocation,
better-sqlite3 and libuv included, is about 50 MB across all arenas; capping
the arenas at two moves it into the main arena and saves ~15 MB, which is why
`start.sh` sets it.

glibc's own account (`malloc_info` through gdb, 4,000 VUs, default arenas):
10 arenas holding 104 MB of address space, 34 MB of it free in 1,869 fragments
and no `mmap`ed chunks. That free space is what `MALLOC_ARENA_MAX=2` returns.

Anonymous RSS against connection count (one boot, 150 s in, glibc default):

| VUs   | anon RSS | p99      |
| ----- | -------- | -------- |
| 1,000 | 237 MB   | 10.2 ms  |
| 2,000 | 276 MB   | 44.2 ms  |
| 4,000 | 313 MB   | 136.7 ms |
| 8,000 | 392 MB   | 2,375 ms |

About 20 KB per open connection, linear: socket and request state on both
sides of the V8 boundary, nothing that grows faster than the load.
