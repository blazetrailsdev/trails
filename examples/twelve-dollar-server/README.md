# TypeScript + trails

A port of [`submissions/ruby-rails-gambitboy`](https://github.com/arjaythedev/twelve-dollar-server-challenge/tree/main/submissions/ruby-rails-gambitboy)
(full Rails 8.1) onto trails, the TypeScript re-implementation of Rails. Each file mirrors the Rails file
of the same name: `app/controllers/posts-controller.ts` is `posts_controller.rb`,
`app/models/concerns/post/likeable.ts` is `post/likeable.rb`, and so on.

|                     |                                                                              |
| ------------------- | ---------------------------------------------------------------------------- |
| Language            | TypeScript, run by Node.js 26.13.0 (native type stripping)                   |
| Framework           | trails (trailties application, Action Controller API, Active Record, router) |
| Server              | `@blazetrails/rack`'s Node handler (`node:http`), via `trails server`        |
| SQLite driver       | better-sqlite3 13                                                            |
| JWT                 | HS256 verifier on `node:crypto` (`lib/jwt.ts`)                               |
| **Nginx or direct** | **Nginx**: behind `bench/nginx.conf`, the server on `127.0.0.1:3000`         |

## Running it

```bash
sudo bash install.sh   # Node.js 26 + corepack into /opt/node (re-run on hosts set up for Node 24)
bash build.sh          # pnpm install + build of the trails packages this app uses
SQLITE_PATH=... JWT_SECRET=... HOST=127.0.0.1 PORT=3000 bash start.sh
```

The app ships no `config/puma.ts`. Set `WEB_CONCURRENCY=<n>` to run `n`
workers under a cluster master, as Puma reads it into `workers`.

## How it's built

The same as the Rails app:

- **Active Record models** `User`, `Post` and `Like` map the fixed schema. `Like` has a composite primary
  key, and timestamps are off, so `created_at` comes from the column default.
- **Post reads** are one query: `Post.withDetails()` joins the author and selects `like_count` as a
  correlated subquery.
- **Likes** are a primary-key lookup of the post, then `Like.insert(..., { returning: [":post_id"] })`.
- **Validation** lives on `Post`: `normalizes` trims the body, `validates` carries the spec's messages.
- **JWT** is verified on every request: signature, `alg === "HS256"`, numeric `exp` (and `nbf` when
  present), and UTF-8 header and payload segments.
- **Pragmas**: WAL, `synchronous=NORMAL`, `foreign_keys=ON`, plus 512 MiB `mmap_size` and a 64 MiB page
  cache, from `config/database.ts`.
- **Unused middleware removed** in `config/application.ts`, the same list as the Rails app.

## Local measurement

One core, against the Rails app this ports, on the same machine (2026-10-28). Each server was pinned to
one core with `taskset -c 3` and started from a fresh seed copy, and passed `test/test.sh` (42/42) first.
`ab -k -c 16 -n 10000` ran on four other cores, after a 5,000-request warm-up per path. Each figure is
the mean of three runs. CPU µs/req is 1,000,000 / req/s, since the pinned core was saturated.

|                                                        | `GET /posts/250000`      | `GET /feed`              |
| ------------------------------------------------------ | ------------------------ | ------------------------ |
| Rails 8.1.4, Ruby 4.0.5 + YJIT, Puma 8.0.2 (3 threads) | 1,180 req/s, ~850 µs/req | 946 req/s, ~1,060 µs/req |
| trails, Node.js 24.21.0                                | 527 req/s, ~1,900 µs/req | 406 req/s, ~2,460 µs/req |

A later run on 2026-11-01 used the same pinning and `ab` settings, including the framework performance
work merged since (#9427, #9428, #9430, #9437, #9446, #9482). The machine was busy (load 10-24) and
`test/test.sh` was not re-run first, so treat the trails figures as good to about ±10%.

|                                                        | `GET /posts/250000`      | `GET /feed`              |
| ------------------------------------------------------ | ------------------------ | ------------------------ |
| Rails 8.1.4, Ruby 4.0.5 + YJIT, Puma 8.0.2 (3 threads) | 1,204 req/s, ~830 µs/req | 953 req/s, ~1,050 µs/req |
| trails, Node.js 24.21.0                                | 715 req/s, ~1,400 µs/req | 565 req/s, ~1,770 µs/req |

That puts trails at about 0.59× Rails on both paths, up from about 0.44×.

## Bench

`bench/run.sh` is the slim profile harness (RFC 0241). It first runs the challenge's `test/test.sh` on a
fresh seed copy, then a k6 warm-up, then the measured `bench/load.js` run. It writes `record.json`,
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
OUT=/tmp/plain bash bench/run.sh                    # plain pass: the results table
OUT=/tmp/cpu PASS=cpu bash bench/run.sh             # + CPU by package and top self-time functions
OUT=/tmp/alloc PASS=alloc bash bench/run.sh         # + bytes per request by package and function
OUT=/tmp/rails APP=rails bash bench/run.sh          # the challenge's Rails submission, plain pass
```

A warm-up that crosses the challenge's k6 thresholds is ignored. If the measured run crosses them, the
record says `"thresholds_ok": false` and the report says so, and `run.sh` still writes both, then exits
with k6's status (99), so the daily `perf.yml` job goes red on a breach.

`PASS=cpu` profiles with `--cpu-prof`. `PASS=alloc` loads `bench/alloc-hook.mjs`, which samples
allocations from just before the measured run to just after it (`SIGUSR2` / `SIGWINCH`). The report is
`$OUT/report.md`. For a closer look at one profile:

```bash
node bench/cpu-profile.mjs /tmp/cpu/prof pkg                    # self time by package
node bench/cpu-profile.mjs /tmp/cpu/prof incl 40                # inclusive time by function
node bench/cpu-profile.mjs /tmp/cpu/prof under 30 sql            # what runs below a function
node bench/cpu-profile.mjs /tmp/cpu/prof callers 20 rbObjClone   # who calls a function
node bench/cpu-profile.mjs /tmp/cpu/prof attribute 30 ruby-compat
node bench/heap-profile.mjs /tmp/alloc/prof "$(jq .http_reqs /tmp/alloc/record.json)" incl 40
```

Given a directory, `cpu-profile.mjs` picks the server's profile. `--cpu-prof` also writes one for the
`trails server` launcher, which is almost all `node:internal`.
