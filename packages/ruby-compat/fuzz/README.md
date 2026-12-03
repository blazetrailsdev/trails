# compat-fuzz

Differential fuzzing of one ruby-compat function against the Ruby method it
ports. Both sides get the same seeded inputs. Outputs are compared as Ruby
`inspect` text and as structural JSON. Raised errors are compared by class and
message. Each side is also timed in ns/op. Every run is logged to SQLite, so
match rate and speed can be compared over time.

Not published (outside `lib/`), not run in CI. Needs `ruby` on `PATH`. Ruby runs with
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
```

`run` exits 1 when any case mismatches. The seed is printed, so a run can be
repeated exactly with `--seed`.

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

| status                  | meaning                                                                   |
| ----------------------- | ------------------------------------------------------------------------- |
| `match`                 | same `inspect`, same JSON (or same error class and message)               |
| `inspect` / `wire`      | only the `inspect` text differs / only the JSON differs                   |
| `both`                  | both differ                                                               |
| `error_class`           | both raised, different classes                                            |
| `error_message`         | same class, different message                                             |
| `ts_raised`/`rb_raised` | only one side raised                                                      |
| `encoding`              | same text, but one side is a binary (ASCII-8BIT) String or a `Uint8Array` |
| `int_float`             | TS returned an integer where Ruby returned an equal Float                 |
| `lossy_input`           | mismatch on an input JS cannot hold faithfully (integral Float, a Symbol) |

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
