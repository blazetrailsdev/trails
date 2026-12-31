# @blazetrails/parity — layout and baselines

The Rails-parity tooling: the comparers, the ratchet gates and their
registers, the stats sync and the vendor citation tools. Sources are under
`lib/`, their tests under `test/` at the same relative path, and `bin/parity.js`
is the `parity` command. `eslint/` holds the lint rules a port runs wherever it
lives: the ones that read parity data (the Rails manifests, the receipt tags,
the conventions table) and the ones about promises, `Date`, `process` and raw
control bytes. A rule about trails' own test schema, SQL, thor or packages
stays in the repository's root `eslint/`.

## Running in another repository

`parity` acts on the repository holding the `parity.config.ts` nearest the
working directory, never on the one this package sits in. The config names
where output goes (`outputDirs`) and which Ruby files nothing ports
(`unportedFiles`); omitted, output is `parity/output/<tool>`. `parity:class-paths`
records the exports of a package that no Ruby constant answers in
`constant-residue.json` in its `registerDir` (`parity/`), and writes no file where there are none.
`rubyCompatSubpathMap` names the JSON
`no-node-builtins` reads for its fix; without it the fix imports the ruby-compat
barrel. The rules read `eslintManifestDir`, and a process holding two configs reads
each file's own. There `no-bare-ruby-compat-import.json` lists the packages kept off
that barrel, with `"."` for a root `lib/`. A repository that is one gem puts `lib/`,
`test/` and `parity/` at its root and names `tsRoot: "lib"`.
`test/fixtures/one-gem/` is a complete example (its `one-gem.eslint.mjs` is the `eslint.config.mjs`: under that name trails' own `eslint .` would load it and read the fixture's manifests), and `test/one-gem.test.ts` runs
the gates in it. A gate holds every compared package no `parity.config.ts` exempts
from it, there as in trails, from a mark file under `parity/`. The commands in
`TRAILS_ONLY` (`lib/commands.ts`) read files only trails has and refuse to run.

### Setting up a repository

Install the tool, the libraries the rules read types with, and the port's own
runtime:

```bash
pnpm add -D @blazetrails/parity eslint lint-staged tsx typescript typescript-eslint vitest
pnpm add @blazetrails/ruby-compat
```

`scripts/parity-standalone/fixture/` holds a working copy of each config file
below. The ones named `standalone.*` are `tsconfig.json`, `tsconfig.test.json`,
`eslint.config.mjs`, `.pnpmfile.cjs` and `.gitignore`, renamed so that trails' own
tools do not load them. `scripts/parity-standalone/run.sh` copies them beside
connection-pool outside this workspace, runs the install lines, the hooks and the
`parity` CI steps it reads from this section, and holds each number to the one
trails reports.

**Config.** `parity.config.ts` exports `defineParityConfig({ ... })`: `sources`
names the gem's repository, ref and paths, `packages` the port, and `conventions`
the names Ruby and TypeScript spell differently. Give its `tokenRenames` the row
`rb: "js"`: the file names a test expects are compared under that extension, and
without the row they read as `fake_env.undefined`. `parity vendor:fetch` clones the
gem into `vendor/` and writes `vendor/sources.lock.json`; commit the lockfile and
ignore the clone, `parity/output/` and `parity/eslint/rails-*.json`. Ignore the
clone as `vendor/*` with `!vendor/sources.lock.json`: `vendor/*/` does not match a
clone that a worktree links from another checkout, and `parity staged` then stops
with `EISDIR`. Seed the
registers under `parity/` once: each gate that lacks its mark names the file,
`import-cycles` starts from `{ "edges": [] }`, and once `origin/main` holds a first
commit, `tsc --build`, `parity api` and `parity class-paths --record` write the
constant tables, and `constant-residue.json` if it has a row. After that they only shrink.

**Assertion receipts.** `parity/assertion-receipts.ts` holds the Ruby assertions
the port cannot make because JavaScript has no value to assert on. `parity test`
reads it if it is there. It exports one record, named for the package in camelCase,
from `<package>:<test file> › <describe> › <test>` to a list of
`AssertionReceipt` (`@blazetrails/parity/lib/test-compare/assertion-receipts.js`):
the `kind` and `value` of the Ruby assertion, the kind it counts `as` (`null` drops
it), and the `reason`. `packages/connection-pool/parity/assertion-receipts.ts` is an
example.

**Hooks.** Copy the four files in [Git hooks](#git-hooks), and give lint-staged
`"*": "parity control-bytes"`.

**Lint.** `eslint.config.mjs` loads the config with `tsImport`, passes it to
`configureParityPlugin` and registers the plugin as `blazetrails`. The rules read
the manifests `parity comparison` writes, so run it before a first lint.
`rails-test-name-parity` is the exception: its `rails-test-names.json` comes from
trails' own `scripts/build-rails-test-names-manifest.ts`, so it reports nothing
in another repository.
`no-bare-ruby-compat-import` reads a list you keep by hand: create
`no-bare-ruby-compat-import.json` in `eslintManifestDir`, holding `["."]` for a root
`lib/`. Without it the rule reports nothing.
typescript-eslint reads types through TypeScript 6; with TypeScript 7 installed,
pin its `typescript` peer to 6 as `standalone.pnpmfile.cjs` does.

**CI.** The job needs Ruby 3.3 and Node 26, and a checkout deep enough to hold
`origin/main`, which the only-shrink checks read:

```yaml
- run: pnpm install --frozen-lockfile
- run: pnpm exec parity vendor:fetch
- run: pnpm exec tsc --build
- run: pnpm exec parity comparison
- run: pnpm exec eslint --max-warnings 0 .
- run: pnpm exec parity promises --all
- run: pnpm exec parity lint:counts
- run: pnpm exec parity import-cycles
- run: pnpm exec parity api:sends
- run: pnpm exec parity control-bytes
- run: pnpm exec parity marks
```

A job that only lints has no manifests, so the rules that read them report nothing.
There, run `pnpm exec parity comparison --only=privates-manifest` after
`parity vendor:fetch` and before eslint.

`parity explain <gate> <package> <ts file> <name>` says where a finding is in Ruby
and here, whether a mark or baseline row already holds it, and how to fix it. The
gates are `calls`, `calls:args`, `calls:ruby-compat`, `params`, `blocks`,
`arity`, `arms:throws`, `predicates` and `extra`.
`parity explain <name>` finds a method or test in the vendored gem.

### What it holds

`@blazetrails/parity/ruby-conventions` exports the convention rows that describe
Ruby itself (`HOOK_DEFINITION_NAMES`, `PROTOCOL_DEFINITION_NAMES`, `RUBY_SKIP_GROUPS`) for the config's
`conventions`. Rows about a trails package stay in trails' `parity/conventions.ts`.

Every gate is a `parity:*` script in the root `package.json`, each a one-line
alias for the bin: `pnpm parity:api:calls` is `parity api:calls`, and
`parity --help` lists them all. (The older `api:*` / `test:compare` aliases
still delegate, but they are deprecated and deliberately undocumented — write
`parity:*` everywhere.)

The comparison tools live in four directories, two here and two still under
`scripts/`:

| Directory                           | Subject compared                      | Entry point  |
| ----------------------------------- | ------------------------------------- | ------------ |
| `packages/parity/lib/api-compare/`  | Ruby → TS public API surface          | `compare.ts` |
| `packages/parity/lib/test-compare/` | Rails tests → trails tests            | `compare.ts` |
| `scripts/fixtures-compare/`         | Rails fixtures/models → trails ones   | `compare.ts` |
| `scripts/schema-compare/`           | `schema.rb` → the canonical TS schema | `compare.ts` |

The naming rules `conventions.ts` applies and the test extractor
(`extract-ts-core.ts`, `gates.ts`, `assertion-kinds.ts`, `types.ts`) live in
`packages/app-parity/lib/`, the comparer users install for their own apps;
`parity:app <name>` runs it on an app under `examples/`. With `--readiness`, after a whole `pnpm parity:api` run, it also lists the unported Rails APIs the app calls. `parity:app --manifest` writes the Rails manifest that `@blazetrails/app-parity` ships, `packages/app-parity/lib/rails-manifest.json`, which `release.yml` builds and git ignores.

`packages/parity/lib/` itself holds what all four share — `conventions.ts` (the
Ruby→TS name and path translation table, and the source `docs/ruby-ts-conventions.md`
is generated from), `unported-files/`, and the manifest writer.

`unported-files/` assembles the exclusion register. Its entries live in the
package they describe, under `unportedFiles` in `packages/<pkg>/parity.config.ts`
(so `packages/html-sanitizer`'s holds loofah's and
rails-html-sanitizer's), plus the root `parity/unscoped.ts`
for the entries that carry no `package` (those match across every package —
that is what "unscoped" means, and it is why they cannot be filed under a
package name). A package config is a plain default export
`satisfies PackageParityConfig`, checked by `validatePackageParityConfig` when
`loadPackageParityConfigs` reads it. Every gate holds every package by default;
a config's `exempt` takes a package out of one, with a receipt (`PERMANENT` or
`CONVERGEABLE <story-id>`) per gate. How a gate holds a unit, where that varies, is
a setting of the unit: `extraSurface`, `classPathSeats` and `ownMovedCredit`. `index.ts`
concatenates every package config's `unportedFiles` with `parity/unscoped.ts`
into `UNPORTED_FILES`
and owns the three `is*Unported` predicates every consumer imports through the
`@blazetrails/parity/unported-files` subpath; `types.ts` is the single home for
the entry schema and the `UnportedFile` type. Never move an entry between
modules by adding or removing its `package` field — that changes what
parity:api and parity:test exclude. A `tests:` entry names the extracted
description, which is the `def test_` name with its `test_` prefix stripped
(`test_memsize` is `memsize`); a `test_`-prefixed entry matches nothing. A `testFile` keeps enough of its leading path to miss
a ported namesake: activerecord's `cases/binary_test.rb` must not match
activemodel's `cases/type/binary_test.rb` or arel's
`cases/arel/nodes/binary_test.rb`.

`parity/baseline.json` is the pre-split snapshot of the register, held to an
only-shrink rule: adding an exclusion never touches it, and retiring a
pre-split entry means deleting that one row by hand in the same commit.

## Naming rules

- **The main entry point of a compare dir is `compare.ts`**, with its test as
  `compare.test.ts`. (`test-compare/test-compare.ts` was renamed to
  `compare.ts` under RFC 0092; historic CI log parsing in
  `packages/parity/lib/sync-stats/sync.ts` still recognizes the old name.)
- **A lint entry point is `lint-<subject>.ts`** — a file you can run directly,
  which exits non-zero when its baseline has moved the wrong way. Everything a
  lint entry point imports is a plain library module named for its contents,
  not `lint-`-prefixed. `assertion-ratchet.ts` is such a library: it holds the
  mark contract that `lint-assertion-mismatches.ts` enforces, and is not itself
  an entry point.

## The legacy-spelling gate

`lint-legacy-script-names.ts` (`pnpm parity:legacy-names`, and a step in the
`Rails API/Test Comparison` job) fails on any retired compare-script spelling
anywhere outside `vendor/rails/` and build output. The deprecated aliases in
the root `package.json` keep out-of-repo callers working; they are not a
licence to write the old names in a comment, a doc or a script. The fix for a
hit is always the `parity:*` spelling — the three-entry allowlist in
`legacy-script-names.ts` is closed.

## Everything in the namespace is read-only unless asked to write

A bare `parity:*` invocation reports and exits; writing is always an explicit
flag (`--write` on the ratchets, `--reseed` on the baselines). That includes
`parity:test:stubs`, which lists the stub files it _would_ generate and creates
none until you pass `--write` — it used to write by default, and a single
verification run once produced 200 files that a `git add -A` swept into a
commit.

## The whole stack in one command

`parity comparison` runs every comparison gate over the repository, and
`parity comparison --package <name>` the same stack scoped to one package.
`GATES` in `lib/comparison.ts` lists them; the ones that read files only trails
has are left out elsewhere. With several `--package`, each package's stack runs in turn, and the
gates that read the whole source run once after them.

- `--only=<gate>` runs one gate and the gates it reads, and
  `--only=post-compare/<script>` one post-compare script.
- `PARITY_GATE_JOBS=<n>` sets how many gates run at once, by default the cores
  less one.
- With `GITHUB_ACTIONS=true` each gate is a log group, and each failing row is an
  annotation on its file and line. GitHub shows the first ten of a step.
- A whole run ends by writing `package-summary.json`, the file trailmap reads, to
  the config's `outputDirs.comparison` (by default `parity/output/comparison`).
  Its `coverage` says per gate whether a package is `enrolled`, `not-enrolled` or
  `not-run`. `parity packages` refuses the outputs of a `--package` run unless
  `--allow-scoped` is given.

`parity stats` writes `parity-stats.v1.json` beside `package-summary.json` from the output files
of a whole run, or of the `--package` runs of the units named after `--scoped`, failing on one with no outputs. It holds the per-package API,
private-method and test rows, the two call totals, the bump-ledger rows, and in `coverage` which
packages and gates the run covered and why each other package is excluded.
`lib/parity-stats.v1.schema.json` pins its shape: a changed or removed field needs a new version.

`parity comparison:scopes [<unit> ...]` checks that a scoped run gives a unit the
verdict the whole run gives it. It runs the whole stack once, then the scoped one for
each unit named (every unit by default), and exits 1 on a failing row only one of the
two has. `PARITY_GATE_JOBS` also bounds how many units run at once.
Run it on a tree that holds `origin/main` and whose sources nothing edits meanwhile: a gate
of the whole run refuses an artifact of other sources than the tree's, or a package
`origin/main` has and the tree lacks.
`parity/scoped-verdicts-mark.json` lists the disagreements that have a story, as the
output prints them, and a listed row that no longer disagrees fails:

```json
{ "<unit>/<gate>": [{ "side": "scoped", "row": "…", "receipt": "CONVERGEABLE <story-id>" }] }
```

`parity changed` runs through `parity comparison`, so it works in any
repository with a root `parity.config.ts`.

## Git hooks

A repository copies these four files, in husky's `.husky/` or git's own hooks
directory. `test/one-gem.test.ts` reads them from here and runs each one.

`pre-commit`:

```sh
node_modules/.bin/lint-staged && node_modules/.bin/parity staged
```

`pre-push`:

```sh
node_modules/.bin/parity pre-push
```

`post-merge`:

```sh
node_modules/.bin/parity lint:rewritten merge
```

`post-rewrite`:

```sh
node_modules/.bin/parity lint:rewritten "$1"
```

- `parity staged` rewrites and stages the constant tables and
  `constant-residue.json` when a commit adds or removes a class, constant or module.
- `parity pre-push` type-checks the tree. It runs no comparison gate: CI does, and
  `parity changed` runs them locally when you want them.
- `parity lint:rewritten` lints the files a rebase or merge changed, which no
  pre-commit hook saw. It reports and never fails.
- `parity control-bytes [path...]` fails on a raw control byte, which makes grep skip a
  file as binary. Give it every staged file from the lint-staged config:
  `"*": "parity control-bytes"`. A line of `parity/binary-files.txt` is a `grep -E`
  pattern for paths that are binary; anchor it with `(^|/)`, not `^`, since lint-staged
  passes absolute paths. It needs GNU grep.

`hooks` in the root `parity.config.ts` names what else they run. Every entry is
absent by default, and its step is then left out:

| Entry        | What it runs                                                                                                                                                                 |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `typecheck`  | The type check, in `pre-push` and before `staged` pairs a new class. **Without it `pre-push` checks no types.**                                                              |
| `linkVendor` | What puts a vendored clone the worktree lacks in `vendor/`. Without it the commit stops and names `parity vendor:fetch`.                                                     |
| `generators` | The repository's own generated files: its `run` runs when the commit stages a path `inputs` matches, and what `outputs` matches is staged. Trails' are in `parity/hooks.ts`. |

## Moving the generated output

`PARITY_OUTPUT_DIR=<dir>` moves everything the API and test comparers generate
to `<dir>/api-compare`, `<dir>/test-compare` and `<dir>/eslint` (the gitignored
ESLint manifests; the committed ones stay). `lib/output-dir.ts` resolves it.
Give each `parity comparison --package <pkg>` its own directory and several can
run at once, as `pnpm parity:changed` does: it gives each changed package
`lib/output/changed/<pkg>` and runs `--jobs=<n>` of them together (or
`PARITY_CHANGED_JOBS`, by default a quarter of the cores; 1 runs them in turn).
Only a failed package's directory outlives the run. Unset, the paths are the ones the config's `outputDirs` names.

## The AR closure rollup

`parity:api` prints an `AR closure` line beside `Data layer`: the data-layer
packages plus only those support-gem files ActiveRecord/ActiveModel actually
`require`. `api-compare/ar-closure.ts` derives that file set by walking
`require` lines from `vendor/rails/{activerecord,activemodel}/lib`
transitively and writes `api-compare/output/ar-closure.json` on every run, so a
moved `require` changes the scope with no code change.

## Baselines, marks and excludes

Every file below records **known, unfixed divergence**. They are all
**only-shrink**: a row is a debt entry saying "we know this is wrong and have
not fixed it yet", never a licence to leave it, to copy the shape into new
code, or to add a sibling row for code you are writing right now. Converging a
divergence makes its row stale and turns the gate red — delete that one row by
hand.

| Path                                                | Kind              | Enforced by                 |
| --------------------------------------------------- | ----------------- | --------------------------- |
| `packages/<pkg>/parity/call-mismatches-exclude/`    | exclude (sharded) | `lint-call-mismatches.ts`   |
| `packages/<pkg>/parity/call-mismatches-unreviewed/` | mark (sharded)    | `lint-call-mismatches.ts`   |
| `packages/<pkg>/parity/body-pins.json`              | pin               | `lint-body-pins.ts`         |
| `schema-compare/invented-baseline.json`             | baseline          | `schema-compare/compare.ts` |

**Do not move these files.** They are referenced by path from CI workflow steps
and from the lint tooling, and the sharded ones (`call-mismatches-*`) are split
per source file so that sibling branches touching different files do not
conflict.

**Do not hand-edit the JSON, and do not `--write`/reseed to add a row.** Write
through `serializeBaseline` (`api-compare/baseline-json.ts`): a naive
`JSON.stringify`/`json.dumps` escapes non-ASCII punctuation such as em-dashes
and reds the unit tests. A reseed rewrites the whole tree and buries the one
row you meant to add in an unreviewable diff.

For the api-compare call gate specifically, the debt metric is the **row
count**, not the unreviewed-reason count — see
[CONTRIBUTING.md](../../CONTRIBUTING.md#row-count-is-the-debt-metric-the-unreviewed-count-is-not).
