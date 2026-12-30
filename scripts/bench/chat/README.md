# chat bench

The request-path benchmark of [`examples/chat`](../../../examples/chat) (RFC 0381)
and of its Rails baseline, Campfire on Redis and Solid Queue (`APP=rails`).

`run.sh` runs `examples/chat/test/performance/smoke.js` on a fresh copy of the
seed, then a k6 warm-up, then the measured `http.js` run, and writes
`record.json`, `report.md`, the k6 summary, GC logs and any profiles to `$OUT`.
It uses the profilers and `harness.sh` in [`scripts/bench`](..), as
[`conduit/run.sh`](../conduit) does, and writes the same record fields, plus:

- `bench`: `"chat"`. A record without it is a conduit record.
- `baseline`: for `APP=rails`, `Campfire on Redis and Solid Queue (Ruby …, Rails 8.1.4.1)`.
- `worker_cpu_us_per_req`: the Solid Queue worker's CPU from the start of the
  measured run until its queue is empty, divided by the run's requests.
- `cable_backend` and `cache_backend`: the Action Cable adapter and cache store the app
  under test runs in `performance`, read from its `config/` (`solid_cable` and
  `solid_cache_store`, or `redis` and `redis_cache_store`).
- `redis_cpu_us_per_req`: Redis's CPU over the same window as the worker's, divided by the
  run's requests.
- `redis_peak_memory_bytes`: the Redis unit's `memory.peak`.

After the smoke check, the warm-up and the measured run, `run.sh` waits for the queue
to drain (no ready, claimed or due scheduled jobs). It fails if a job failed, the worker
has exited or no job finishes for 120 s while jobs are
queued. After the measured run it
still writes the record, with `worker_cpu_us_per_req` null, then exits 1.

**Rig shape.** The web process runs alone on `SERVER_CPU` (0), with its
hyperthread siblings idle. The Solid Queue worker runs in its own unit on
`WORKER_CPU` (the first CPU off the web process's core), and k6 on every CPU
off both cores. Redis runs in its own unit on `REDIS_CPU`, the worker CPU's hyperthread
sibling, or the worker's own CPU where it has none. `cpu_us_per_req` is the web unit's
alone: Redis's CPU and memory are never added to it. As in conduit, the
units need `sudo` for `systemd-run`; without it they are pinned with `taskset`
and CPU and memory are not reported.

**Redis.** Every start of the app, in either pass, first starts a new, empty
`redis-server` on `127.0.0.1:$REDIS_PORT` (`PORT` + 10000), and gives web and worker its
`REDIS_URL`. It never uses a server that is already running. It runs with chat's
`config/redis.conf` when the app has one, and always with upstream's settings: no
append-only file and no snapshots. It stops with the app, whether the run passes, fails or is
interrupted. An app on Solid Cable and Solid Cache gets one too, and leaves it idle, so both
sides of a pair run the same processes.

Set up once on Ubuntu. The `install.sh` scripts run as root: `examples/chat/install.sh`
installs Node, k6, Redis (the version `install-redis.sh` pins, built from source), jq and
sqlite3, and `rails/install.sh` installs jemalloc and builds
Ruby 3.4.13 with YJIT into `/opt/ruby`. `examples/chat/build.sh` writes the seed and
`cookies.txt` both apps use.

```bash
sudo examples/chat/install.sh && examples/chat/build.sh
sudo scripts/bench/chat/rails/install.sh && scripts/bench/chat/rails/build.sh   # APP=rails only
```

Each pass is one command:

```bash
OUT=/tmp/chat-plain bash scripts/bench/chat/run.sh                 # plain pass: the results table
OUT=/tmp/chat-cpu PASS=cpu bash scripts/bench/chat/run.sh          # + CPU by package and top self-time functions
OUT=/tmp/chat-alloc PASS=alloc bash scripts/bench/chat/run.sh      # + bytes per request by package and function
OUT=/tmp/chat-rails APP=rails bash scripts/bench/chat/run.sh       # Campfire on Redis and Solid Queue, plain pass
```

**Every HTTP pass runs fixed work.** The plain, cpu and alloc passes run `ITERATIONS`
iterations of the mix (default 480, 601 requests) at `VUS=2`, after `WARMUP_ITERATIONS`
(default 160). `http.js` seeds each iteration's choices from its number, so every run sends
the same requests. `DURATION` sets only when memory is sampled. At the 200 users the passes
ran before 2026-12-22 (alloc) and 2026-12-23 (plain and cpu), the web core was saturated: up
to 88 of about 500 requests hit k6's 60 s timeout and still counted as requests, so every
per-request figure fell as timeouts rose (37 to 51 MB allocated on one build), and the random
mix differed from run to run. Do not compare per-request figures across that change. A run
with a failed or timed-out request crosses the k6 thresholds: `run.sh` exits non-zero, and
`paired.mjs` fails a chat comparison that holds one.

`TRAILS_DIR` runs the harness and its k6 scripts against another checkout's
`examples/chat`. `paired.sh` and `release-perf.yml` use it so that both sides run the
new side's workload.

`PASS=cpu` and `PASS=alloc`, and `cpu-profile.mjs` / `heap-profile.mjs` for a
closer look (with `APP_DIR=examples/chat`), are described in
[the bench README](../README.md#profiling-passes).

## The cable pass

`PASS=cable` measures Action Cable fan-out, the work Campfire's
`examples/chat/test/performance/chatter.js` exercises (that script stays as
ported; it logs lines and measures nothing). `cable.mjs`, pinned to `K6_CPUS`:

1. opens `SOCKETS` sockets (default 100), socket _n_ signed in as user _n_, each
   subscribing to `PresenceChannel`, `UnreadRoomsChannel`, `HeartbeatChannel`,
   room 1's `RoomMessagesChannel` stream and the `rooms` and `[user, :rooms]` Turbo
   streams;
2. waits until all `6 × SOCKETS` subscriptions are confirmed;
3. posts `MESSAGES` messages (default 100) to room 1 at `RATE` per second (default 5);
4. times every socket's `append` of every message from the moment its post was sent.

The run fails if a subscription is rejected or unconfirmed within
`CONFIRM_TIMEOUT_MS`, a post does not answer 200, or a delivery is missing
`DELIVERY_TIMEOUT_MS` after the last post. `record.json` (`pass: "cable"`) has
`delivery_p50_ms` / `p95` / `p99`, `deliveries_expected` / `deliveries_received`,
`cpu_us_per_delivery` (the web unit's CPU over the post phase),
`memory_bytes_per_socket` (the web unit's `memory.current` growth from before the
sockets open to after they are confirmed, divided by `SOCKETS`), `heap_bytes_per_socket`
(the live JS heap's growth over the same window; null for Rails),
`redis_cpu_us_per_delivery` (the Redis unit's CPU over the post phase),
`redis_peak_memory_bytes`, `cable_backend`, `cache_backend` and
`cable_polling_interval_ms`, read from `config/cable.ts` (or Campfire's
`config/cable.yml`). On Redis the interval is null, since the adapter does not poll. On Solid
Cable a run with no interval fails. Solid Cable delivers on its next poll, so every latency
includes a 0 to `cable_polling_interval_ms` wait, half of it on average;
`report.md` states it.

On Redis the harness also subscribes to room 1's stream itself, so it sees each `PUBLISH` when
Action Cable does. That splits every latency the same way for both apps, each as `_p50_ms` and
`_p95_ms`:

- `publish`: from sending the post to the publish. The request up to its broadcast, with any wait
  for the web core.
- `first_delivery`: from the publish to the first socket's frame. The listener and the first write.
- `fan_out`: from the first socket's frame to the last one's. Decoding, encoding and writing it
  for each socket.
- `post`: from sending the post to its response, which is sent after the broadcast.

The run fails if the harness does not see every publish.

`cable-hook.mjs` forces a full GC in the web process before each reading of the live heap,
the first of them before the sockets open. Without it `memory_bytes_per_socket` also
measured how far V8's heap had grown at boot: a process that started smaller read
as using more per socket. Records before 2026-12-22 lack that GC and
`heap_bytes_per_socket`; do not compare their memory per socket with later ones. Rails
runs no GC first.

`CPU_PROF=1` adds a V8 CPU profile of the web process, boot included, to a trails cable
run's `prof/`. The profiler raises CPU per delivery, so compare that run with no other.

The signed stream names are generated for the run's `SECRET_KEY_BASE` by
`examples/chat/test/performance/create-signed-stream-names.ts` (trails) and
`rails/create-signed-stream-names.rb` (Campfire, whose GlobalIDs name app
`campfire`), not copied from upstream's script.

**Results on the rig** (c7i.4xlarge, Xeon Platinum 8488C, systemd units, `RATE=5`, trails
`49f7e94eb6` and Campfire running at once on separate cores, 2026-12-29, both apps on Redis, one
boot; means of 10 paired rounds at 100 sockets and of 2 at the other counts):

| sockets | app    | p50      | p95       | p99       | web CPU per delivery | web memory per socket |
| ------- | ------ | -------- | --------- | --------- | -------------------- | --------------------- |
| 100     | trails | 60 ms    | 95 ms     | 188 ms    | 765 µs               | 108 KB                |
| 100     | rails  | 44 ms    | 69 ms     | 118 ms    | 632 µs               | 270 KB                |
| 300     | trails | 73 ms    | 143 ms    | 350 ms    | 354 µs               | 107 KB                |
| 300     | rails  | 87 ms    | 164 ms    | 207 ms    | 477 µs               | 178 KB                |
| 600     | trails | 109 ms   | 478 ms    | 648 ms    | 262 µs               | 102 KB                |
| 600     | rails  | 2,017 ms | 3,503 ms  | 3,686 ms  | 386 µs               | 146 KB                |
| 900     | trails | 1,217 ms | 1,793 ms  | 1,920 ms  | 229 µs               | 108 KB                |
| 900     | rails  | 9,643 ms | 17,305 ms | 17,879 ms | 417 µs               | 138 KB                |

Every run received every delivery. CPU per delivery falls as sockets rise because each post's
fixed cost is shared by more recipients, so compare it between apps at one socket count only.

**Where a delivery's time goes**, p50 of the same rounds:

| sockets | app    | post to publish | publish to first socket | first to last socket |
| ------- | ------ | --------------- | ----------------------- | -------------------- |
| 100     | trails | 44 ms           | 7 ms                    | 15 ms                |
| 100     | rails  | 26 ms           | 3 ms                    | 28 ms                |
| 300     | trails | 45 ms           | 7 ms                    | 35 ms                |
| 300     | rails  | 29 ms           | 4 ms                    | 90 ms                |

The stages do not add up to the delivery p50: the last one runs to the last socket, where the
delivery p50 is over every socket, and medians do not add.

At 100 sockets trails delivers later because its post request takes longer to reach the
broadcast; its fan-out takes half the time of Rails'. By 300 sockets the fan-out outweighs the
request, and trails' p50 is the lower one. Trails sends the first frame later because the request
goes on to finish on the same thread before the listener runs.

**Saturation.** On one web core of the rig, Campfire saturates between 300 and 600
sockets (1,500 to 3,000 deliveries a second): its p50 goes from 87 ms to 2.0 s.
Trails saturates between 600 and 900 sockets (3,000 to 4,500 deliveries a second):
its p50 goes from 109 ms to 1.2 s (0.8 and 1.7 s). On Solid Cable, 2026-12-20, both points were in
the same ranges. The default, 100, stays below both.

```bash
OUT=/tmp/chat-cable PASS=cable SOCKETS=100 bash scripts/bench/chat/run.sh
```

## The Rails baseline

`rails/campfire-rails-8.1-solid-queue.patch` moves upstream Campfire v1.5.13
(`vendor/campfire/v1.5.13`) from Resque to Solid Queue, and from Rails `main` to 8.1.4.1,
the version trails targets. Action Cable and the cache stay on Redis, with upstream's
`config/cable.yml`, `config/redis.conf` and `:redis_cache_store`, as in `examples/chat`.
`rails/build.sh` clones a clean v1.5.13 into `tmp/campfire` (`CAMPFIRE_DIR`),
from `vendor/campfire` when it is fetched and from GitHub otherwise, at upstream's
commit. It applies the patch, failing if the patch does not apply, then runs
`bundle install`, checks that Rails is 8.1.4.1 and precompiles assets. It then
copies trails' seed: there is no second seed, and the cookies in `cookies.txt`,
signed by trails with `SECRET_KEY_BASE=dummy`, sign Rails in unchanged.
`rails/start.sh` fails if the patch is not applied, and takes `web`, `jobs` and
`reset` as `examples/chat/start.sh` does.

- **Ruby**: 3.4.13, the checkout's `.ruby-version`, from `/opt/ruby` when present,
  with YJIT (`RUBY_YJIT_ENABLE=1`; `rails/build.sh` fails on a Ruby built without it).
- **Allocator**: jemalloc, preloaded as upstream's `Dockerfile` does (`libjemalloc2`,
  or set `JEMALLOC` to its path); `rails/start.sh` fails without it. Trails runs on
  glibc malloc with `MALLOC_ARENA_MAX=2` (`examples/chat/start.sh`).
- **Puma**: one process (`WEB_CONCURRENCY=0`) with 5 threads, upstream's
  `RAILS_MAX_THREADS` default; set `RAILS_MAX_THREADS` to change it (`run.sh`
  passes it, and `CAMPFIRE_DIR`, to both units). Upstream's `database.yml` sizes
  the connection pool from it too, so Rails gets 5 connections where
  `examples/chat/config/database.ts` gives trails 10.
- **Assets**: `rails/build.sh` runs `assets:precompile`, as `examples/chat/build.sh`
  builds trails' assets.
- **Redis**: the server `run.sh` starts for either app: the same binary, and the same
  settings, since upstream's `config/redis.conf` and chat's are one file.
- **Solid Queue**: `config/queue.yml` is `examples/chat`'s file.
- **Gems**: `rails` is pinned to 8.1.4.1, solid_queue to 1.7.2, the version trails ports, and
  propshaft, importmap-rails, turbo-rails and surfguard to the revisions
  upstream's lock had. Resque stays in the Gemfile, unused, because
  `lib/tasks/resque.rake` and `config/initializers/resque.rb` load it.

Campfire calls three Rails 8.2 APIs that 8.1.4.1 lacks, each found by booting
the app; each is replaced with the code the trails port uses:

| Upstream                                                              | Replacement                                                              | Port                                  |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------- |
| `config.load_defaults 8.2`                                            | `config.load_defaults 8.0`                                               | `config/application.ts`               |
| `ActiveSupport::TimeFormats.register(:epoch, …)`                      | `Time::DATE_FORMATS[:epoch] = …`                                         | `config/initializers/time-formats.ts` |
| `has_json :settings, restrict_room_creation_to_administrators: false` | `store_accessor` and `Account#restrict_room_creation_to_administrators?` | `app/models/account.ts`               |

## Paired runs and the rig

`scripts/bench/paired.sh` and `scripts/bench/rig.sh` run chat with `BENCH=chat`,
as they run conduit (see [the conduit README](../conduit/README.md#the-bench-rig-rigsh-rig-teardownsh)).
`OLD_APP` / `NEW_APP` pick each side's app, so `OLD_APP=rails` runs trails against
the Campfire baseline. Each side has its own web core, worker core and two k6
cores (defaults: web 0 and 4, worker 1 and 5, k6 2-3 and 6-7, with their
hyperthread siblings); `paired.sh` exits 2 if one side's k6 or worker cores touch
the other side's web core.

```bash
BENCH=chat OLD_REF=main NEW_REF=<branch> PASSES="plain cable" \
  PAIRS="rails:trails trails:trails" MARKET=on-demand RIG_MINUTES=300 \
  OUT=/tmp/rig bash scripts/bench/rig.sh
```

`PASSES` and `PAIRS` (old app:new app) are looped on one rig, each into
`$OUT/<pass>-<old>-<new>`; `BENCH_ENV` (for example `SOCKETS=600`) is exported on
the rig. A pass can carry its own variables after an `@`, separated by commas, so one boot can run
several socket counts: `PASSES="cable cable@SOCKETS=600,ROUNDS=2 cable@CPU_PROF=1,ROUNDS=1"`. Its
results go to `$OUT/cable@SOCKETS=600,ROUNDS=2-<old>-<new>`. A plain round takes about 2 minutes and a cable round about 40 seconds, plus
about 10 minutes of setup, so set `RIG_MINUTES` above that total. `rig.sh`
copies each pass and pair back as it finishes, so a run the rig's self-shutdown or a spot
interruption cuts short loses only the pair in progress.

**Calibration**, A/A on the rig, both sides on Redis 8.12.2, 10 rounds per pass on one boot,
2026-12-29 (trails `ef36cfc038`, 480 iterations at `VUS=2`; cable `SOCKETS=100`):

| pass  | metric                    | mean   | single round    | deviation per round | limit      |
| ----- | ------------------------- | ------ | --------------- | ------------------- | ---------- |
| plain | `cpu_us_per_req`          | −0.05% | −0.85 to +1.06% | 0.57%               | fail +1.5% |
| plain | `p95_ms`                  | +0.31% | −3.9 to +4.7%   | 2.4%                | warn +5%   |
| plain | `peak_rss_bytes`          | −1.06% | −6.2 to +6.3%   | 3.6%                | warn +5%   |
| plain | `rss_anon_bytes`          | −0.65% | −5.5 to +9.1%   | 4.3%                | warn +5%   |
| plain | `worker_cpu_us_per_req`   | +0.18% | −1.2 to +2.0%   | 1.1%                | warn +2%   |
| cable | `cpu_us_per_delivery`     | +0.10% | −8.3 to +7.3%   | 5.1%                | fail +6%   |
| cable | `memory_bytes_per_socket` | +0.43% | −10 to +13%     | 7.2%                | warn +10%  |
| cable | `heap_bytes_per_socket`   | −0.02% | −0.18 to +0.07% | 0.07%               | fail +3%   |
| cable | `delivery_p95_ms`         | +2.18% | −21 to +31%     | 17%                 | warn +20%  |

All 20 plain runs sent 601 requests, with none failed or timed out, and all 20 cable runs
received every delivery. Each limit is at least twice the deviation of the mean of `paired.sh`'s
default three rounds, rounded up: CPU per delivery's is 2.9%, so +6%. CPU per request's is 0.33%,
but it was measured on one boot, so its limit is conduit's +1.5% and not +0.7%. On Solid Cache its
deviation was 3.5% per round and its limit +4%. To read a smaller change, run more rounds.

Limits that stay as they were: RSS +5% and memory per socket +10%, which these figures support, and
the +2% on allocated bytes per request and +3% on live heap per socket, which come from the hosted
runner's A/A below. The other limits are set again from the table. `p99_ms` has no limit for chat:
k6's summary export has no p99 unless asked for one, so it is never measured. Redis's own CPU and memory are
reported and have no limit.

**When the apps or the backends differ.** The limits compare an app with itself, so when one side
is Rails, or the two sides' `cable_backend` or `cache_backend` differ, `paired.mjs` reports and
does not gate: its output has `apps` or `backends`, naming each side's, and a metric over its
limit is a warning that names both. A
failed run, a crossed k6 threshold, a missing round or a gated metric that was not measured still
fails. The limits apply when both sides run the same app on the same backends.

**Releases.** `release-perf.yml`'s `chat-alloc` job runs on a GitHub runner for each
`v*` tag, pairing it with the tag before: four alternating `PASS=alloc` runs,
then four alternating `PASS=cable` runs at 100 sockets. The `record` job appends the new
side's records to `perf/release-history.jsonl` on `perf-data`, and each pass's paired
difference to `perf/release-paired.jsonl`, beside conduit's. A pass that fails has no
paired difference, leaves the other's records in place, and neither affects conduit's
job. When the old ref has no chat app, the job says so, records
the new ref alone and makes no comparison. The seed is cached under a key of the seed
scripts, `build.sh`, `config/database.ts` and `db/`.

The job uploads the last 1 MB of the Solid Queue worker's `jobs.log` when every run of that pass succeeded, and all of it, gzipped, when one did not.

The job fails when a pass's mean rises above its gate: allocated bytes per request +2%,
live heap per socket +3%, or when a gated metric was not measured. Memory per socket above +10% is an Actions warning. CPU and
latency are recorded but not checked, since a shared runner's timing is too noisy. A run
that crosses the k6 thresholds fails its pass. The limits were checked with this A/A on the hosted
runner, both sides on Redis, 2026-12-29, 10 rounds per pass over five runners (trails `ddf21d2bb1`):

| pass  | metric                    | mean   | single round    | deviation per round |
| ----- | ------------------------- | ------ | --------------- | ------------------- |
| alloc | `alloc_bytes_per_req`     | +0.01% | −0.23 to +0.21% | 0.15%               |
| alloc | `cpu_us_per_req`          | +0.53% | −3.4 to +3.3%   | 2.2%                |
| cable | `heap_bytes_per_socket`   | +0.08% | −0.02 to +0.21% | 0.07%               |
| cable | `memory_bytes_per_socket` | −1.26% | −7.7 to +8.8%   | 5.2%                |
| cable | `cpu_us_per_delivery`     | −3.41% | −16 to +3.5%    | 6.4%                |
| cable | `delivery_p95_ms`         | +9.13% | −75 to +261%    | 92%                 |

The gates stay at +2% and +3%, and the warning at +10%. Twice the deviation of the job's two-round
mean is 0.2% for allocated bytes, 0.1% for live heap and 7.4% for memory per socket, so noise does
not reach any of them.

A 4-vCPU runner has no core left for k6 after the web and worker cores, so the job
gives k6 the core the web process does not use (`K6_CPUS=2-3`), which it shares with the
worker and Redis.

**Trails against Rails**, both on Redis, 2026-12-29, one rig boot, trails `ef36cfc038`, two
rounds of each pass (plain at `VUS=2`, cable at 100 sockets):

| pass  | metric                      | trails      | Rails       |
| ----- | --------------------------- | ----------- | ----------- |
| plain | `cpu_us_per_req`            | 127, 126 ms | 80, 80 ms   |
| plain | `req_per_s`                 | 7.9, 7.9    | 12.3, 12.2  |
| plain | `p95_ms`                    | 633, 628 ms | 374, 372 ms |
| plain | `worker_cpu_us_per_req`     | 27, 27 ms   | 23, 23 ms   |
| plain | `redis_cpu_us_per_req`      | 10, 10 ms   | 9.2, 9.2 ms |
| cable | `cpu_us_per_delivery`       | 820, 807 µs | 668, 638 µs |
| cable | `delivery_p95_ms`           | 97, 94 ms   | 74, 69 ms   |
| cable | `memory_bytes_per_socket`   | 110, 118 KB | 300, 306 KB |
| cable | `redis_cpu_us_per_delivery` | 600, 597 µs | 611, 599 µs |

Each message to room 1 queues a job that publishes once for each of its members, up to 10,000, who
has the room unread or is connected to it, so most of Redis's CPU is publishes and not the measured deliveries.

The figures of 2026-12-22, on Solid Cable and Solid Cache, are in RFC 0381's Changelog and are not
comparable. The `chat-request-path-cost` RFC holds a story per hot site.
