# bench

Benchmarks that run outside vitest, whose transform inflates a microbenchmark.
Each imports the built packages, so run `pnpm build` first.

```sh
pnpm tsx scripts/bench/ruby-compat-dispatch.mts      # ns per call, one row per case
pnpm tsx scripts/bench/activerecord-load-records.mts
pnpm tsx scripts/bench/activerecord-relation-delegation.mts
pnpm tsx scripts/bench/activerecord-relation-clone.mts
NODE_OPTIONS=--expose-gc pnpm tsx scripts/bench/actionview-form-helpers.mts [old checkout]
pnpm tsx scripts/bench/activesupport-delegation.mts [checkout]
pnpm tsx scripts/bench/actionpack-form-url.mts [old checkout]
pnpm tsx scripts/bench/nokogiri-html5-fragment.mts [old checkout]
pnpm tsx scripts/bench/chat-request-copies.mts [old checkout]
pnpm tsx scripts/bench/connection-pool-with.mts [old checkout]
ruby --yjit scripts/bench/actionpack-form-url.rb     # the same cases on the vendored Rails
```

`ruby-compat-dispatch.mts` is the bench RFC 0267's figures come from: 200,000
warm-up calls, then the best of 5 timed runs of 2,000,000 calls (200,000 for a
case over 1 µs), in ns per call. The first row is the loop floor; an indented
row is the native form of the row above it.

`activerecord-relation-delegation.mts` is the bench RFC 0266's open question 2
figures come from. It times a class method and a scope called on a relation,
once served by the method `GeneratedRelationMethods#generate_method` defined
and once by the Relation Proxy's miss path (`method_missing`), which a model
whose `generateRelationMethod` defines nothing always takes. It ends with the
`/feed` chain of `examples/conduit` (`FeedsController#show`'s
`Post.withDetails().newestFirst().limit(20)`) and the number of delegated
calls in it, counted by that model's `generateRelationMethod`, which
`method_missing` calls once per delegated call.

Only the class-method rows separate the two paths: the miss path is about
1.7 µs slower there. A scope call builds a relation, which costs about 55 µs,
so the scope and `/feed` rows differ by less than their run-to-run noise.

`activerecord-relation-clone.mts` times `rbObjClone` on the `/feed` relation
(`Relation#clone`, Rails' `spawn`), beside the cost of making an object on its
prototype with the `method_missing` Proxy in the chain and without it. The
Proxy costs nothing at `Object.create` or `Object.setPrototypeOf`; it costs at
`instanceof`, which walks the chain through it.

`actionview-form-helpers.mts` times what one quick-reaction form of `examples/chat`
costs in helpers: `FormBuilder#submitDefaultValue` and `Name#human` when no translation is
defined, with `I18n::Backend::Fallbacks` included as in `production.ts`, `tagOptions` for
its three tags, and the functions below them. Given the path of another built checkout, it
loads both builds in one process, runs 1,200 alternating slices of each case, and prints
each side's 10th-percentile time and the median old/new ratio. Those ratios are the `@perf`
receipts of trails#11725. Two identical builds read 0.96x to 1.03x. With `--expose-gc` it
also prints the bytes each call allocates.

`activesupport-delegation.mts` times a call through a `delegate`d method: one whose module a class
includes (`ControllerHelper` into `ActionView::Base`), one to a `config` option, and one to a method
the target inherits. It measures one build per process; give it another built checkout to compare.

`actionpack-form-url.mts` times what one form of `examples/chat` costs in Action Pack: a named
route helper with a non-empty `defaultUrlOptions`, which keeps it off `OptimizedUrlHelper`'s short
path, and `maskedAuthenticityToken` with its steps. Given the path of another built checkout, it
pairs the two builds as `actionview-form-helpers.mts` does. `actionpack-form-url.rb` runs the same
cases on the Rails in `vendor/rails`, and needs the gems Action Pack depends on.

`chat-request-copies.mts` times the copies and casts behind one page of `examples/chat`: the hex of
a cached fragment (`unpack1 "H*"`), Base64 of 20 KB and of a CSRF token (`pack "m"`), `dup` of a
sanitizer allow-list, `String#b` and `Coder#dumpCompressed` of a fragment, a timestamp column's
cast, and `is_a?`. Given the path of another built checkout, it pairs the two builds as
`actionview-form-helpers.mts` does.

`connection-pool-with.mts` counts the `AsyncLocalStorage#run` calls of an uncontended
`ConnectionPool#with` and measures its CPU time. Given the path of another built checkout, it
alternates 40 rounds of the two builds and prints the median ratio.

## conduit

[`conduit/`](conduit/README.md) is the request-path benchmark of `examples/conduit` and the Rails
app it ports: a k6 load run with plain, CPU-profile and allocation passes.

## Request-path harnesses

`conduit/run.sh` and `chat/run.sh` share `harness.sh` (CPU pinning, systemd
units, cgroup counters, k6) and the profilers beside it: `prof-hooks.mjs`,
`alloc-hook.mjs`, `cpu-profile.mjs`, `heap-profile.mjs`, `summarize.mjs` and
`report.mjs`. A `record.json` names its bench in `bench`; one without it is a
conduit record.

### Profiling passes

In both harnesses, `PASS=cpu` profiles with `--cpu-prof`. `PASS=alloc` loads `alloc-hook.mjs`, which samples
allocations from just before the measured run to just after it (`SIGUSR2` / `SIGWINCH`). The report is
`$OUT/report.md`. For a closer look at one profile (set `APP_DIR` to the app, for example `APP_DIR=examples/chat`, so its frames fold into `app/`):

```bash
node scripts/bench/cpu-profile.mjs /tmp/cpu/prof pkg                    # self time by package
node scripts/bench/cpu-profile.mjs /tmp/cpu/prof incl 40                # inclusive time by function
node scripts/bench/cpu-profile.mjs /tmp/cpu/prof under 30 sql            # what runs below a function
node scripts/bench/cpu-profile.mjs /tmp/cpu/prof callers 20 rbObjClone   # who calls a function
node scripts/bench/cpu-profile.mjs /tmp/cpu/prof attribute 30 ruby-compat
node scripts/bench/heap-profile.mjs /tmp/alloc/prof "$(jq .http_reqs /tmp/alloc/record.json)" incl 40
```

Given a directory, `cpu-profile.mjs` picks the server's profile. `--cpu-prof` also writes one for the
`trails server` launcher, which is almost all `node:internal`.

`prof-hooks.mjs` also runs `v8.GCProfiler` in every process `NODE_OPTIONS` reaches, restarting it on
`SIGUSR2` at the start of the measured run. `record.json` reports two fields from it:
`heap_growth_per_scavenge_bytes`, the mean old-space promotion per scavenge, and
`promoted_bytes_per_req`, the old-space growth summed over the run's scavenges divided by its
requests. `--trace-gc` and `--trace-gc-nvp` cannot stand in for them: `trails.js` re-executes
`bin/trails` through `AppLoader.execApp` (`trailties/lib/app-loader.ts`) without node's own flags,
so they log only the launcher's boot. On 2026-12-07 (c7i.4xlarge, main) conduit's was 1.37 MB per
scavenge and 12.3 KB per request at 4,000 users.

The same `SIGUSR2` empties the GC log, so `gc_count`, `gc_busy_pct`, `major_gc_max_ms` and
`major_gc_p50_ms` start at the measured run (in `PASS=alloc` they also take any GC from the
`SIGWINCH` heap-profile write after it). Records in `perf/history.jsonl` and
`perf/release-history.jsonl` whose `trails_sha` predates trails#11260 also count boot and the k6
warm-up: their `gc_count` and `gc_busy_pct` are higher, and their major-GC figures include boot's
collections. Do not read that break in either series as a GC change.

`nokogiri-html5-fragment.mts` times `HTML5.fragment` and `DocumentFragment#dup` on a chat message
body, pairing two builds as `actionpack-form-url.mts` does. Rendering a message of `examples/chat`
makes five of each. The `maxErrors` row is the parser that records errors, which no message uses.
The other rows time what a message's `css`, `xpath` and `to_html` calls are made of; the `:not`
row is the shape of chat's `SanitizeTags` selector.
