# compat-fuzz

Differential fuzzing of one ruby-compat function against the Ruby method it
ports. Both sides get the same seeded inputs. Outputs are compared as Ruby
`inspect` text and as structural JSON. Raised errors are compared by class and
message. Each side is also timed in ns/op. Every run is logged to SQLite, so
match rate and speed can be compared over time.

Not published (outside `lib/`), and not run per PR: `.github/workflows/compat-fuzz.yml`
runs every spec daily, at a fixed seed that reds the job and at a date seed
that only reports. Needs `ruby` on `PATH`. Ruby runs with
`--disable-gems`, so `require` loads the default gems that ship with Ruby
(uri 0.13.3, bigdecimal 3.1.5 on 3.3.11), the versions trails mirrors, and not
newer ones installed alongside them.

```sh
pnpm compat:fuzz list                         # specs in fuzz/specs/
pnpm compat:fuzz run string-swapcase          # by file name, or by spec name ("String#swapcase")
pnpm compat:fuzz run                          # every spec
pnpm compat:fuzz run kernel-float --seed 7 --count 1000 --iterations 500
pnpm compat:fuzz history kernel-float         # match rate and ns/op per run
pnpm compat:fuzz show 12 --status error_message
pnpm compat:fuzz coverage --uncovered         # cited exports no spec calls
```

`run` exits 1 when any case has a status other than `match`, `lossy_input`,
`int_float`, `encoding`, `symbol` or `permanent`. The seed is printed, so a run can be
repeated exactly with `--seed`.

## Coverage

`coverage` lists every top-level `lib/` export (function, class, each variable
declarator, `export default`) whose JSDoc cites `vendor/ruby/`, whether a spec's
`ts` call reaches it, directly or through a declaration in the spec file (a type-only import does not count), and per-file totals. `coverage-exclude.json` holds the exports that cannot be
fuzzed (I/O, threads, process, sockets), keyed `lib/<file>.ts#<name>`, each with
a reason. It is only-shrink: `coverage` exits 1 on an entry that is no longer a
cited export or that a spec now calls, so the entry is deleted.

## Writing a spec

One file per method in `specs/`. It needs the TS call, a Ruby lambda, and one
generator per argument:

```ts
import { swapcase } from "../../lib/string/case-mapping.js";
import { gen } from "../gen.js";
import { defineSpec } from "../spec.js";

export default defineSpec({
  name: "String#swapcase",
  ts: (s: string) => swapcase(s, []),
  rb: "->(s) { s.swapcase }",
  args: [gen.string()],
});
```

`permanent` lists divergences that cannot converge (RFC 0274, "Permanent
gaps"): `{ match, receipt }`, where `match(args, ts, rb)` is a predicate over the
decoded input and both outcomes, narrowed to the one difference the receipt
names, and `receipt` is `PERMANENT <citation>` (a CLAUDE.md section or a dated
operator ruling) or `CONVERGEABLE <story-id>`. Any other receipt is refused when
the spec loads. A mismatching case a predicate matches reports as `permanent`
and does not fail `run`. A receipt no case matches, or a `CONVERGEABLE` one
whose story is done or closed, is reported as stale, and is added to
`$GITHUB_STEP_SUMMARY` in CI. Without `tasks` on `PATH` the story check is
skipped, and one line names the stories it could not check.

`rbSetup` runs Ruby code before the lambda is built, for example
`require "bigdecimal"`. `count` sets the spec's default number of cases.

Generators: `gen.string({ charset, maxLen })` (`charset` is `ascii`, `alpha`,
`digits`, `unicode`, a short list of known-tricky characters, or `any`, random
code points across every plane), `int({ min, max })`, `float()`,
`bool()`, `nil()`, `sym()`, `constant(...)`, `oneOf(...)`, `array(g)`,
`hash(k, v)`, `any()`. Each generator has a list of edge cases (blank and
Unicode-whitespace strings, case-mapping oddities like `ǅ` and `ß`, ints at the
2^31, 2^53 and 2^63 limits, `-0.0`, `NaN`, `Infinity`). These run first, then
the seeded random samples, deduplicated. Pass `edges: false` to turn them off.

## Statuses

| status                  | meaning                                                                                                    |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| `match`                 | same `inspect`, same JSON (or same error class and message)                                                |
| `inspect` / `wire`      | only the `inspect` text differs / only the JSON differs                                                    |
| `both`                  | both differ                                                                                                |
| `error_class`           | both raised, different classes                                                                             |
| `error_message`         | same class, different message                                                                              |
| `ts_raised`/`rb_raised` | only one side raised                                                                                       |
| `encoding`              | same text, but one side is a binary (ASCII-8BIT) String or a `Uint8Array`                                  |
| `int_float`             | TS returned an integer where Ruby returned an equal Float, alone or as an Array element                    |
| `lossy_input`           | mismatch on an input JS cannot hold faithfully (integral Float, a Symbol, a Hash with an integer-like key) |
| `symbol`                | same value, but a String starting with `:` inspects as a Symbol                                            |
| `permanent`             | mismatch a spec's `permanent` receipt matches                                                              |

The last two come from JS having one number type and no Symbol type. They are
kept apart from the other statuses so they do not hide real differences.

## Database

The default is `~/.trails/compat-fuzz.db`, outside every worktree, so history
lasts after a worktree is removed. Override it with `--db` or `COMPAT_FUZZ_DB`.

- `runs`: one row per spec run. It records the spec, seed, case and match
  counts, `ts_ns_per_op`, `rb_ns_per_op`, the git sha, branch and dirty flag,
  and the node and ruby versions.
- `cases`: one row per input. It records the status, the input in wire JSON,
  each side's `inspect` text, wire JSON and error.

```sh
sqlite3 ~/.trails/compat-fuzz.db \
  "SELECT spec, git_sha, matches*1.0/cases, ts_ns_per_op/rb_ns_per_op FROM runs ORDER BY id"
```

Perf is the time for all cases, averaged per call. Each side runs a warm-up of
one tenth of the iterations first. Node is timed outside vitest. Inputs are
decoded before the timer starts. A call that raises still counts toward the time.
