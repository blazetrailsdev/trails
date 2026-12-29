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
| **Nginx or direct** | **Nginx**: behind nginx, the server on `127.0.0.1:3000`                      |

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

The bench harness lives in [`scripts/bench/conduit`](../../scripts/bench/conduit/README.md).

### Rig results, 2026-12-06

Solo plain passes on one c7i.4xlarge (on-demand), server alone on core 0 in a cgroup, k6 on other cores,
4,000 users for 3 minutes after a 20 s ramp, challenge repo at `917f5a82`, with
`scripts/bench/conduit/run.sh`. Two passes per side, on two boots: Rails and trails main on one, trails
`f8fb864232` on the other. Every pass had a 0% error rate. All three reach the same request rate, which
the load script fixes, so req/s does not separate them.

|                                            | CPU µs/req    | p50          | p99      | GC busy  | peak RSS   |
| ------------------------------------------ | ------------- | ------------ | -------- | -------- | ---------- |
| Rails 8.1.4, Ruby 4.0.5 + YJIT, Puma 8.0.2 | 1,270 / 1,291 | 1.26–1.28 ms | 24–26 ms | —        | 259–267 MB |
| trails main `6f858b2608`                   | 1,229 / 1,246 | 1.65–1.67 ms | 79–88 ms | 7.4–7.6% | 334–341 MB |
| trails `f8fb864232`                        | 1,224 / 1,235 | 1.44–1.46 ms | 67–74 ms | 6.0–6.1% | 562–567 MB |

- CPU per request on main is about 3% below Rails, short of the 10% target. Allocation on main is
  236 KB per request (allocation pass), under the RFC 0271 target of 250 KB.
- The gap to Rails is the tail: p99 is about 3× Rails'. Main scavenges every ~285 ms (1,140 in a run,
  about 6.2 ms each) against ~430 ms on `f8fb864232`, with the same ~60 mark-compacts. Main holds
  ~230 MB less memory.
- Locally (one core, `/health`, 150 users, `--trace-gc --trace-gc-nvp`), main promotes about 9 KB per
  request on every scavenge, and about 25 KB on the feed mix. The holders are dead old-space objects
  whose recorded old-to-new slots keep the request's young objects alive until the next mark-compact
  (`request-graph-outlives-a-scavenge-interval`), found with a Node build that dumps the old-to-new
  remembered set by host:
  - the once-wrapper `BroadcastLogger#dispatch` builds for a block (`broadcast_logger.rb:207-214`),
    which V8 allocates in old space because it is assigned straight to a property;
  - the obsolete hash table `Map#clear` leaves behind on the long-lived `ExecutionContext` store
    (`execution_context.rb:43-45`) and on the query cache's `Store` (`query_cache.rb:83-86`);
  - the `stripThenable` proxy handler, rebuilt per call.

  With the four released, promotion falls from 25 to 11.7 KB per request on the feed mix (9 to 0.2 on
  `/health`) and heap growth per scavenge from 3.06 to 1.46 MB.

Shares of busy CPU on main (`PASS=cpu`, 250 µs interval), for the sites RFC 0271's stories targeted
(before: the RFC's 2026-12-02 profile):

| Site                                               | before   | after                 |
| -------------------------------------------------- | -------- | --------------------- |
| `stmt.columns()`                                   | 3.75%    | 0.95% self, 1.5% incl |
| `statementTail` and bind-index scans               | about 2% | 0.1%                  |
| `_plainDataClone`                                  | 2.85%    | 3.7% self             |
| `loadSerializedAttributes`                         | 0.8%     | under 0.1%            |
| better-sqlite3 `prepare` (no story, per Non-goals) | —        | 9.4% self             |

### Rig results, 2026-12-07

Same rig and load as above, all passes on one boot: Rails, trails main `6396394f5a` and the
RFC 0271 second-profile branch `3969b3dc67`, two plain passes each, 0% errors throughout.

`3969b3dc67` included a descriptor-reading `_plainDataClone` that was later reverted for
allocating 2 KB more per clone (`plain-data-clone-without-per-key-descriptors`), so these branch
figures and the `paired.sh` result below include that change. A pass of the shipped code is pending.

|                                            | CPU µs/req    | p50          | p99        | GC busy  | peak RSS   |
| ------------------------------------------ | ------------- | ------------ | ---------- | -------- | ---------- |
| Rails 8.1.4, Ruby 4.0.5 + YJIT, Puma 8.0.2 | 1,424 / 1,482 | 1.53–1.65 ms | 33–37 ms   | —        | 273–279 MB |
| trails main `6396394f5a`                   | 1,344 / 1,298 | 1.83–1.95 ms | 105–117 ms | 7.5–7.6% | 356–363 MB |
| trails `3969b3dc67`                        | 1,172 / 1,204 | 1.61–1.70 ms | 61–69 ms   | 4.7–4.8% | 344–354 MB |

- CPU per request is 16–19% below Rails on the same boot, past RFC 0271's 10% target. Rails measured
  ~12% higher on this boot than on 2026-12-06's, so compare within a table, not across them.
- `paired.sh`, 3 rounds at 200 users, old = main, new = the branch: CPU per request −7.1% (−6.1 to
  −8.3), p99 −7.1%, anonymous RSS −11.2%, req/s unchanged.
- Scavenges keep the same pace (1,137–1,152 per run, median interval ~250 ms) since allocation is
  unchanged (238.5 KB/req), but each one copies less: mean scavenge 6.7 → 3.8 ms, and mark-compacts
  fall from 59 to 33–34 per run. That is the released request graph (`request-graph-outlives-a-scavenge-interval`)
  showing at 4,000 users; the `--trace-gc` pass meant to give per-scavenge growth in bytes logged only the launcher,
  which re-executes `bin/trails` without node's flags; `record.json`'s `heap_growth_per_scavenge_bytes`
  now measures it in the serving process.
- p99 is still about 1.8× Rails'.

Busy-CPU shares, main 2026-12-06 → branch 2026-12-07 (`PASS=cpu`):

| Site                                    | main | branch |
| --------------------------------------- | ---- | ------ |
| `runMicrotasks`                         | 2.2% | 2.01%  |
| `_chainEntry` (`object.ts`)             | 1.2% | 1.00%  |
| `rbCallSuper` (`include.ts`)            | 1.0% | 0.66%  |
| better-sqlite3 `prepare` (Non-goal)     | 9.4% | 8.51%  |
| `writeUtf8String` (response body write) | 2.9% | 2.98%  |

### What the `@perf` figures measure

Each `@perf` tag RFC 0271's second-profile work added names the bench below. Promotion and promise
counts were measured locally on one core with the feed mix (600 users) and `/health` (150 users),
using `--trace-gc-nvp` for promoted bytes and an `async_hooks` init counter for promises.

| Tag  | Where                                                                             | Measures                                                |
| ---- | --------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 97%  | `BroadcastLogger#dispatch` once-wrapper (`activesupport/lib/broadcast-logger.ts`) | promoted bytes per `/health` request, 9 → 0.2 KB        |
| 29%  | `QueryCache::Store#clear` and `#check_version` (shift each entry)                 | promoted bytes per 30-entry clear, microbenchmark       |
| 12%  | `stripThenable`'s hoisted handler (`activesupport/lib/strip-thenable.ts`)         | promoted bytes per feed request                         |
| 4%   | `_monRunHeld` (`ruby-compat/lib/monitor.ts`)                                      | promises per feed request, 200 → 192.5                  |
| 16%  | `_chainEntry`'s miss sentinel (`ruby-compat/lib/object.ts`)                       | time per cached-miss lookup, microbenchmark             |
| 1.5x | `_slotHolder` and its memo (`ruby-compat/lib/include.ts`)                         | `rbCallSuper` busy share on the feed mix, 1.01% → 0.69% |

With all four holders released, about 11.7 KB per feed request is still promoted, at 40 users as at 600. It is not requests caught in flight by a scavenge, and no old-to-new slot host shows it. It is
filed as `request-promotes-eleven-kb-with-no-slot-holder`.

`ExecutionContext.clear` no longer carries the 40% tag. Its store is a plain object with no prototype,
as a Ruby `{}` is, and `clear` is `hashClear`, which leaves no obsolete table. `QueryCache::Store`
keeps its tag: a plain object there made `size` and `@map.shift` O(n). It was a native `Map` when the
figures in this paragraph were taken. Promoted bytes per
`/feed` request, measured locally on 2026-12-08 with `--trace-gc-nvp` at 600 users (one core, a
synthetic 30,000-post seed, `ab -k` on `/feed` only, 40,000 requests): 22.01 KB before and 21.96 KB
after. With both stores on `Map#clear` the same run gives 36.41 KB. The challenge's k6 mix was not
available for this run, so these compare with each other and not with the 11.7 KB figure.

The query cache's `Store` is now a ruby-compat `Hash`, so that it looks a key up by `eql?`. Its receipt
was measured again on 2026-12-29, with `--trace-gc-nvp` over 600 stores that are filled and cleared in
turn (median of three runs, on a loaded machine, not the feed mix):

| Entries | Promoted per clear, `shift` | with `clear()` | Time to clear, `shift` | with `clear()` |
| ------- | --------------------------- | -------------- | ---------------------- | -------------- |
| 3       | 0.09 KB                     | 3.2 KB         | 1.3 µs                 | 0.4 µs         |
| 10      | 9.1 KB                      | 8.9 KB         | 3.7 µs                 | 0.4 µs         |
| 30      | 19.5 KB                     | 27.0 KB        | 11.8 µs                | 0.5 µs         |
