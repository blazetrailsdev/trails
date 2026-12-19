# chat bench

The request-path benchmark of [`examples/chat`](../../../examples/chat) (RFC 0381)
and of its Rails baseline, Campfire on the Solid stack (`APP=rails`).

`run.sh` runs `examples/chat/test/performance/smoke.js` on a fresh copy of the
seed, then a k6 warm-up, then the measured `http.js` run, and writes
`record.json`, `report.md`, the k6 summary, GC logs and any profiles to `$OUT`.
It uses the profilers and `harness.sh` in [`scripts/bench`](..), as
[`conduit/run.sh`](../conduit) does, and writes the same record fields, plus:

- `bench`: `"chat"`. A record without it is a conduit record.
- `baseline`: for `APP=rails`, `Campfire on the Solid stack (Ruby …, Rails 8.1.4.1)`.
- `worker_cpu_us_per_req`: the Solid Queue worker's CPU from the start of the
  measured run until its queue is empty, divided by the run's requests.

After the smoke check, the warm-up and the measured run, `run.sh` waits for the queue
to drain (no ready, claimed or due scheduled jobs). It fails if a job failed, the worker
has exited or no job finishes for 120 s while jobs are
queued. After the measured run it
still writes the record, with `worker_cpu_us_per_req` null, then exits 1.

**Rig shape.** The web process runs alone on `SERVER_CPU` (0), with its
hyperthread siblings idle. The Solid Queue worker runs in its own unit on
`WORKER_CPU` (the first CPU off the web process's core), and k6 on every CPU
off both cores. `cpu_us_per_req` is the web unit's alone. As in conduit, the
units need `sudo` for `systemd-run`; without it they are pinned with `taskset`
and CPU and memory are not reported.

Set up once on Ubuntu. The `install.sh` scripts run as root: `examples/chat/install.sh`
installs Node, k6, jq and sqlite3, and `rails/install.sh` installs jemalloc and builds
Ruby 3.4.13 with YJIT into `/opt/ruby`. `examples/chat/build.sh` writes the seed and
`cookies.txt` both apps use.

```bash
sudo examples/chat/install.sh && examples/chat/build.sh
sudo scripts/bench/chat/rails/install.sh && scripts/bench/chat/rails/build.sh   # APP=rails only
```

Each pass is one command:

```bash
export VUS=200 DURATION=2m
OUT=/tmp/chat-plain bash scripts/bench/chat/run.sh                 # plain pass: the results table
OUT=/tmp/chat-cpu PASS=cpu bash scripts/bench/chat/run.sh          # + CPU by package and top self-time functions
OUT=/tmp/chat-alloc PASS=alloc bash scripts/bench/chat/run.sh      # + bytes per request by package and function
OUT=/tmp/chat-rails APP=rails bash scripts/bench/chat/run.sh       # Campfire on the Solid stack, plain pass
```

`PASS=cpu` and `PASS=alloc`, and `cpu-profile.mjs` / `heap-profile.mjs` for a
closer look (with `APP_DIR=examples/chat`), are described in
[the bench README](../README.md#profiling-passes).

## The Rails baseline

`rails/campfire-solid.patch` moves upstream Campfire v1.5.13
(`vendor/campfire/v1.5.13`) from Redis and Resque to Solid Cable, Solid Cache and
Solid Queue, and from Rails `main` to 8.1.4.1, the version trails targets.
`rails/build.sh` clones a clean v1.5.13 into `tmp/campfire-solid` (`CAMPFIRE_DIR`),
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
- **Solid settings** match `examples/chat`'s: `config/queue.yml` is the same
  file, Solid Cable polls every 0.1 s and keeps messages a day, Solid Cache
  holds 256 MB.
- **Gems**: `rails` is pinned to 8.1.4.1, the Solid gems to the versions trails
  ports (solid_queue 1.7.2, solid_cache 1.0.10, solid_cable 3.0.12), and
  propshaft, importmap-rails, turbo-rails and surfguard to the revisions
  upstream's lock had. Redis and Resque stay in the Gemfile, unused, because
  `lib/tasks/resque.rake` and `config/initializers/resque.rb` load them.

Campfire calls three Rails 8.2 APIs that 8.1.4.1 lacks, each found by booting
the app; each is replaced with the code the trails port uses:

| Upstream                                                              | Replacement                                                              | Port                                  |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------- |
| `config.load_defaults 8.2`                                            | `config.load_defaults 8.0`                                               | `config/application.ts`               |
| `ActiveSupport::TimeFormats.register(:epoch, …)`                      | `Time::DATE_FORMATS[:epoch] = …`                                         | `config/initializers/time-formats.ts` |
| `has_json :settings, restrict_room_creation_to_administrators: false` | `store_accessor` and `Account#restrict_room_creation_to_administrators?` | `app/models/account.ts`               |
