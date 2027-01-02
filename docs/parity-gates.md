# Parity gates before a PR

The full contract of each step in root `CLAUDE.md` § "Before you open the PR",
which keeps the checklist and the rules every gate shares. `§ "…"` references
name sections of the root file.

Each section is a contract your diff must meet, with the gate that checks it. CI
runs the `parity:*` gates on every push, drafts included, so do not run them as a
matter of course before one. Run a gate to reproduce a failure CI reported, or
before you baseline, tighten or receipt a row.

## Size

```bash
git diff --shortstat origin/main...HEAD -- \
  ':(exclude,glob)**/pnpm-lock.yaml' \
  ':(exclude,glob)**/Gemfile.lock' \
  ':(exclude,glob)**/*.lock.json' \
  ':(exclude,glob)**/__snapshots__/**' \
  ':(exclude,glob)**/*.md' \
  ':(exclude,glob)packages/trails-i18n/lib/rails/locale/**' \
  ':(exclude,glob)packages/trails-i18n/lib/rails/pluralization/**' \
  ':(exclude,glob)packages/trails-i18n/lib/rails/ordinals/[!fg]*' \
  ':(exclude,glob)packages/trails-i18n/lib/rails/ordinals/f[!r]*' \
  ':(exclude,glob)packages/trails-i18n/lib/rails/transliteration/[!ru]*' \
  ':(exclude,glob)packages/trails-i18n/lib/rails/transliteration/r[!u]*' \
  ':(exclude,glob)packages/devise-i18n/lib/rails/**'
```

The `glob` magic is what lets `**/` match a file at the repository root.
Compare against the LOC ceiling in your prompt's "Hard rules" block (see
Workflow). The locale modules under `packages/trails-i18n/lib/rails/` and
`packages/devise-i18n/lib/rails/` are generated, and
`scripts/generate-trails-i18n-locales.test.ts` and
`scripts/generate-devise-i18n-locales.test.ts` check them in CI. The seven files
in trails-i18n that are ported by hand still count, which is why the `ordinals`
and `transliteration` patterns are split by first letters: the five
`ordinals/{fr,fr-CA,fr-CH,fr-FR,gd}.ts` and `transliteration/{ru,uk}.ts`.

## A ported method body

**Did you touch a ported method body?** The call-parity gate checks it.
It detects the highest-frequency fidelity miss in this repo: a TS body that
omits a call the Rails body makes — a dropped delegation, an inlined helper,
an invented shortcut.

```bash
pnpm parity:api:calls   # the call-set ratchet (RFC 0047)
```

The lint reads an artifact on disk and regenerates it first, so a plain
gating run is enough — gating a stale artifact reports movement that never
happened. The regeneration extracts again only the packages whose recorded inputs
changed, of the Ruby side as of the TS side (`packages/parity/lib/extraction-cache.ts`);
`API_COMPARE_FORCE=1` extracts every one. `compare.ts` writes
`call-mismatches.json` only under `--calls`.

**New mismatch?** The right fix is almost always to make the TS body call
what Rails calls. Baselining is the fallback, and it costs a reviewed
one-line `reason` for the row **you** add — never leave the seeded
placeholder there. The debt metric for this baseline is the **row count**,
not the unreviewed-reason count: rows converge by deletion, and inherited
seed strings in rows your PR did not add are not yours to wordsmith and are
not grounds to block a PR (RFC 0084; see
[CONTRIBUTING.md](../CONTRIBUTING.md#row-count-is-the-debt-metric-the-unreviewed-count-is-not)).
A single justified omission can also carry a `@missingRailsCall` JSDoc tag
at the call site instead.

**Converged something?** The baseline is **only-shrink**: fixing a real
divergence makes its baseline row stale and turns the gate red. Delete that
one row by hand. Do **not** `--write`/reseed — a reseed rewrites the whole
exclude tree and buries the one row you meant to retire in an unreviewable
diff. Deleting the row lowers that source's unreviewed count below its
committed high-water mark, so the gate then reports a **STALE high-water
mark**; the remedy is narrow:

```bash
pnpm parity:api:calls:tighten <package>/<tsFile .ts→.json>   # e.g. activerecord/insert-all.json
pnpm parity:api:calls:tighten                                # every stale shard
```

It rewrites only the named mark shards — never the exclude tree.

**The call-ARGUMENT gate** checks what the call-set one cannot see
— a body that calls what Rails calls, with a different argument list, is
green on `parity:api:calls`:

```bash
pnpm parity:api:calls:args   # the call-argument ratchet (RFC 0095)
```

Same only-shrink contract, same no-reseed rule, over the SAME
`call-mismatches-exclude/` shards — its rows carry `kind: "args"` and the
argument list in the key, and each gate reads only its own kind. It gates
`shape` rows — count, order, literal values, kwarg keys. `naming` rows (a
`ref:` identifier spelled differently) are never baselined: in every
package of the AR require-closure (resolved from `ar-closure.ts`) and in any
other package in `NAMING_ENROLLED_PACKAGES` (RFC 0153: every package whose
`parity.config.ts` does not `exempt` it from `callArgsNaming`) every differing identifier is renamed to the Rails
one or, when `classifyPair` files that pair permanent, receipted with
`@missingRailsName <ruby_identifier> — PERMANENT|CONVERGEABLE <story-id>` on
the enclosing declaration. A receipt on a convergeable pair, or one matching
no row, reds the same gate. Everywhere else they remain report-only via
`pnpm parity:api:calls:args:report`. The same gate counts a call the port makes
optionally (`x?.()`, `x?.m()`) where Ruby makes it unconditionally, per Ruby
file, in `packages/<pkg>/parity/optional-call-mark.json`. Drop the `?.`, or
receipt the call with `@missingRailsArgs`. Narrow a mark above its count with
`pnpm parity:api:calls:args:tighten`. It reads the `?.` of the call itself, so
`a?.b.c()` is not counted for `c`. Nor is a call on a receiver the body tests
earlier, even where the test does not protect it (`a = build if a.nil?`, or the
`else` of `if a`). New `shape` row? Pass what Rails
passes; baselining is the fallback and costs a one-line `reason` on the
baseline row. A single argument-shape deviation can instead carry a
`@missingRailsArgs <ruby_call> — PERMANENT|CONVERGEABLE <story-id>` JSDoc tag
at the call site — the call-ARGUMENT twin of `@missingRailsCall`.

**A receipt has two shapes and no prose**: `PERMANENT` alone, or
`CONVERGEABLE` and one story id. A tag that claims neither, a `CONVERGEABLE`
that names no story, and either token followed by more text are errors that name
the `file:line`: the extraction (`pnpm parity:api`) throws on all of them.
ruby-compat's receipts that name their MRI source after `PERMANENT` are read as the
bare token until `ruby-compat-receipts-are-bare-permanent` rewrites them;
`pnpm parity:api:reasons` holds their number, which only shrinks.

**An arm or call your body ADDS to Rails'** — a branch Rails' method does
not take, or a call it does not make — is invisible to both call gates, which
flag only what Rails does and the port omits. Converge it away; where a
ratified language shortcoming forces it, receipt it on the declaration with
`@inventedArm <token> — PERMANENT|CONVERGEABLE <story-id>`, one tag per
invented arm: a control token the arms report files as invented for the pair
(`if`, `loop`, `try`, `rescue`, `throw`), or the name of the call only the TS
body makes. A control-token receipt is per OCCURRENCE: a body that invents
three `if` arms carries three `@inventedArm if` tags, the report discharges
at most that many, and a tag goes stale when the pair invents fewer `if`s
than it has tags. A call-name receipt discharges nothing, since no
gate flags an extra call; it records the deviation at the declaration and
goes stale when the body stops making the call. `pnpm parity:api:arms:throws`
reds on a stale receipt and on one sitting on a declaration no skeleton row
was written for.

**Did you touch a constructor that inlines a Rails body?** Its
`@inlinedFrom` tags are gated both ways (RFC 0188; see docs/porting/modules.md § "A module's
`initialize` is inlined into the constructor"):

```bash
pnpm parity:api:inlined       # the inlined-from staleness gate
pnpm parity:api:inlined:fix   # rewrite a stale citation from the manifest
```

It reds on a tag naming a module with no `initialize` (or a `ClassMethods`
with no `new`), a module the Rails class does not include, prepend or
extend, a `def` in the constructor's own mirrored Ruby file, a tag written
twice or out of Ruby's chain order, or a citation that differs from the
`def` span in `rails-api.json`. Only the last has an autofix. A nested
`ClassMethods` counts as extended only through an explicit `extend` or a
module that extends `ActiveSupport::Concern`. The reverse arm, a constructor missing the tag for a cross-file
body its Rails class reaches, gates every package its `parity.config.ts` does
not `exempt` from `inlinedFromTags`. That set is **only-grow**: a package's
exemption goes in the PR that converts its constructors.

## A signature

**Did you touch a signature?** Parameter NAMES are gated too (RFC 0126) —
`parity:api` prints a `params N/M` figure beside `arity`, `--params` lists
every differing position, and

```bash
pnpm parity:api:params   # the parameter-name ratchet
```

fails on any increase over the committed per-package/per-file mark for the
packages whose `parity.config.ts` does not `exempt` them from `paramNames`;
other packages are measured and reported and join by their own story. A
parameter keeps the Rails identifier, camelCased — so the fix is the rename,
never the mark. Converged one? `pnpm parity:api:params:tighten` writes the
mark DOWN; there is no reseed.

The NUMBER of positional arguments is gated for every compared package (RFC 0423):

```bash
pnpm parity:api:arity   # the arity ratchet
```

counts, per package and Ruby file, each matched pair whose Ruby and TS
positional-argument ranges do not overlap, against
`packages/<pkg>/parity/arity-mark.json`; a package with no mark is held to zero.
`pnpm parity:api --arity` lists every pair. Only-shrink: the fix is Rails'
signature, never the mark. Converged one? `pnpm parity:api:arity:tighten`; there
is no reseed.

**Did you port a Ruby predicate?** `foo?` is answered by `isFoo` (or a
member whose type holds a boolean), never by a value-typed `foo` getter.

```bash
pnpm parity:api:predicates   # the predicate-kind ratchet (RFC 0156)
```

counts, per package, each `foo?` credited only through a `foo` whose type
cannot hold a boolean, against `packages/<pkg>/parity/predicate-kind-mark.json`.
A mark above the count fails too, so narrow it in the PR that converges the row.
Only-shrink: the fix is the predicate, never the mark. Converged one?
`pnpm parity:api:predicates:tighten`; there is no reseed.

**Does Rails make the method private or protected?** Then so does the port:
`private` / `protected` and `@internal`, or its module's private section
(docs/porting/visibility.md).

```bash
pnpm parity:api:visibility   # the visibility ratchet (RFC 0423)
```

counts, per package, each Rails-private or protected method whose port is public
and carries no `@internal`, against `packages/<pkg>/parity/visibility-mark.json`.
Each TS declaration is held to the Ruby entity it mirrors, on its own half, with
what that entity mixes in; a top-level function is held to every entity of the
file, and counts only where all of them hide the name. `rails-private-jsdoc` reads
the declarations ESLint shows it, so it misses a member of an object literal, a
static beside a public instance method and a member another entity of the file
publishes. TS visibility is erased at run time, so no runtime check, and no
assertion inside `publicInstanceMethods`, can stand in for this compare-time one.
A `private` method Rails documents with `# :doc:` is private here, but counts only for
a class member: it takes no `@internal`, which would drop it from the docs, and a
function, an object literal's member or a field typed as a mixed-in function takes no
keyword. An alias takes its target's visibility, and one the extractor does not resolve
is not counted. Nor is a `set` accessor under a public Ruby `name=`, or a name whose
`_name` twin ports the method by its `@missingRailsName`.
Only-shrink: the fix is the modifier or tag, never the mark. Converged
one? `pnpm parity:api:visibility:tighten`; there is no reseed. `--report` lists
every row, and as advisory each Rails-public method whose port is `private` or
`protected`.

**Did you add or rename a `?` or `_` name?** Follow docs/porting/naming-shape.md
§ "A `?` or `_` in a name"; its gate is `pnpm parity:api:naming-shape`
(`--list <pkg>` for the rows).

**Does the Rails method answer its block's value?**

```bash
pnpm parity:api:returns --gate   # the returns-block ratchet (RFC 0260)
```

counts, per package, each matched pair whose Rails body ends in `yield`, in
a call whose block ends in `yield`, or in a call forwarding `&block`
(`returnsBlock` in the Rails manifest), and whose TS signature returns
`void` / `Promise<void>`, against `packages/<pkg>/parity/returns-block-mark.json`.
`with_lock` (`locking/pessimistic.rb:92-99`) is the shape. Only the literal last
statement is read, so a `yield` inside a final `if`, `case` or
`begin … ensure` is not counted: each mark is a floor, not an exact count. Only-shrink: the
fix is returning the block's value, never the mark. A mark above the count
fails too, so narrow it in the PR that converges the row. Converged one?
`pnpm parity:api:returns --gate --tighten`; there is no reseed. Without
`--gate` the command is the report-only caller-read audit.

**Can a consumer import it?**

```bash
pnpm parity:api:exports   # the exports ratchet (RFC 0260)
```

counts, per package, each top-level class, module, function or constant in
a Rails-matched file that no `exports` entry of the package's
`package.json` reaches (a `*` target names every file it matches),
against `packages/<pkg>/parity/unexported-mark.json`. A name is reached when
an entry exports it, through `export *` / `export { … } from` /
`export * as` or a re-exported import, or when a loaded file seats it on a
namespace (`Nodes.Not = Not`, `constSet(Nodes, "Not", Not)`). A helper
function, or a concern's `ClassMethods`, is reached through its host: its file's class or module is
reached and the file names it again. `javascriptIncludeTag`
before trails#10792 is the shape. Only-shrink: the fix is the export,
never the mark. Converged one? `pnpm parity:api:exports --tighten`; there
is no reseed.

**Does anything reach it?**

```bash
pnpm parity:api:dead   # the dead-port ratchet (RFC 0423)
```

counts, per package, the ported bodies no caller reaches, against
`packages/<pkg>/parity/dead-port-mark.json`. `uncalled` is an exported
module-level function under a Rails name that nothing in any package's source
names as a value, where Ruby makes the method private or the function takes
`this`. `unwired` is one that is not exported either. `unreadPrivate` is a class
or module member that Ruby makes private and whose name nothing reads off any
receiver, spells in a string, builds in a template literal or a `+`, or writes in
a `.tt` or `.tse` tag; an assignment reaches a `set` accessor, and a bare name in
its own file reaches a module's member. A method the Ruby runtime calls itself
(`methodMissing`, `respondToMissing`, `initializeCopy`; `RUNTIME_CALLED` in the
gate) needs no reader. A name built any other way is not
seen, nor one whose literal parts total under three characters (`` `is${name}` ``). The gate has no types, so a read off an unrelated receiver counts as
a caller. `dualSpelling` is a class
that spells a Ruby method one way (`indexNameExists`) under an ancestor that
spells it another (`isIndexNameExists`), so it overrides nothing, or a class
with two methods for one predicate. A test is not
a caller. Only-shrink: wire the body to its class, or delete it once you have
checked it for a rule the live path lost; never raise the mark. Converged one?
`pnpm parity:api:dead:tighten`; there is no reseed. `--report` prints every
finding, and two advisory lists: the methods unrelated classes spell two ways,
and the public exported functions without `this` that nothing here names, which an app may call.

**Does it raise what Rails raises?**

```bash
pnpm parity:api:raises   # the raise-message ratchet (RFC 0423)
```

counts, per package and file, the raises with a message literal that the matched port does
not make, against `packages/<pkg>/parity/raise-message-mark.json`. `--report`
prints each one and the two totals: `class`, where the port throws no error of
that class, and `text`, where it throws one with other text between the
interpolations. An identifier's casing, a term `tokenRenames` or `phraseRenames` in
`parity.config.ts` renames (`rails`, `erb`; never the inside of another word), "Ruby on
Rails", and a `:`, `[` or `]` that `inspect` writes beside an interpolation are not a difference; a lost
or added interpolation is. A computed message or class is not read,
nor is a class named `Error`, whose port has another name, unless the port throws
`Error`.
Only-shrink: raise the same class with the same message at the same site.
Where the port cannot (a guard on a missing Ruby library, a hint that quotes Ruby
setup code), receipt the method that raises with
`@missingRailsRaise <ErrorClass> — PERMANENT|CONVERGEABLE <story-id>`, naming the class
Ruby raises. One tag speaks for one raise, and the gate reds on a tag that explains
no differing raise or that sits on a declaration nothing was compared with.
Converged one? `pnpm parity:api:raises:tighten`; there is no reseed.

## A public name

**Did you add any public TS name?** `pnpm parity:api:extra --package <pkg>` — it
lists every public TS method, getter, class, and top-level function in a
Rails-matched file with no Ruby counterpart. Anything you added and can't
trace to a Ruby method is invented surface: delete it, fold it into the
ported method, or tag it
`@noRailsEquivalent PERMANENT|CONVERGEABLE <story-id>`. Do **not** reach for
a baseline allowlist to defer it. The tag is a receipt, not absolution — it
says "known extra surface, not yet removed", and someone will come back for
it.

The extra-surface ratchet (RFC 0117) gates the packages recorded in
`packages/<pkg>/parity/extra-surface-mark.json`, with the pinned/rowless
regimes implemented in `packages/parity/lib/api-compare/extra-surface-mark.ts`:

```bash
pnpm parity:api:extra:gate
```

It is **only-shrink** for every gated package, like the two call gates: a
new public name with no Ruby counterpart raises `novel` or `total` and turns
it red, and the fix is to remove the name — never to raise the mark.
**Converged something?** Narrow the mark with
`pnpm parity:api:extra:tighten`, which writes each dimension DOWN and never
up. There is **no reseed**. The gate also fails on what CI's extra-surface
report fails on: a `@noRailsEquivalent` tag that is stale, redundant (on a name
the scorer already allows), without a permanence claim, or at the top of a file
Rails has. Three regimes exist, and the mark file is the
record of which package is in which:

- **Gated with a row**: `novel` and `total` ratchet down from the row.
  A member carrying its `@noRailsEquivalent PERMANENT` receipt is subtracted
  from both, so a receipted addition is mark-neutral (ruby-compat's
  inventory grows this way). The receipt does not prove a call site; that
  package's rule 1 is not enforced by this gate (see
  [its README](../packages/ruby-compat/README.md#1-only-what-trails-actually-calls)).
- **Pinned**: a package that has burnt its untagged novel surface to zero has
  `novel` pinned at the constant 0 regardless of its row, so widening the row
  cannot clear a red run. The only remedies are a
  `@noRailsEquivalent PERMANENT|CONVERGEABLE <story-id>` receipt at the
  declaration, or deleting the name. Being pinned does **not** exempt
  `total`: a moved-not-novel extra is a name Rails defines in another `.rb`,
  and nothing else in the repo catches that cross-file relocation.
- **Rowless**: a package that burns `total` to zero as well carries no row,
  both dimensions are the constant 0, and the gate fails if a row is
  re-added. Every extra there — novel or moved — needs a receipt at its
  declaration, a deletion, or a relocation to the file mirroring the `.rb`
  that defines it.

A package is pinned or made rowless as a reviewed step of its own burndown
RFC. That direction is **only-grow**: no package is ever un-pinned to turn a
red run green. The mode is the unit's `extraSurface` in its `parity.config.ts`
(`tagged-only` or `rowless`; with none, the unit is held to its mark row), and
dropping an `extraSurface` exemption is a separate decision with its own
burndown, not a mechanical step.

## An `@internal` tag

**Did you write an `@internal` tag?** `@internal` keeps its TypeDoc meaning —
it holds a member out of the generated API reference — but it also drops the
member from the measured surface entirely, so an `@internal` with nothing
behind it hides extra surface for free. Two rules police the pair, both over
`packages/parity/eslint/rails-private-methods.json` (built by `pnpm rails-privates:manifest`
from `rails-api.json`, so both run in the `rails-comparison` CI job):

- `blazetrails/rails-private-jsdoc` **requires** `@internal` where the Rails
  counterpart is private on every host in that Ruby file. Autofixable.
- `blazetrails/unbacked-internal-needs-receipt` (RFC 0121) is the reverse: a
  public declaration carrying `@internal` whose (file, name) is absent from
  the manifest must ALSO carry a `@noRailsEquivalent PERMANENT|CONVERGEABLE`
  receipt, which wins in the extractor so the member re-enters the measured
  surface and is scored `Allowed` rather than vanishing. Not autofixable — the
  remedies are a receipt in one of the two shapes above, or deleting a tag
  that was never earned.
  (A real TS `private`/`protected`/`#` member still confers internal
  unconditionally; only the JSDoc tag yields.)

The reverse rule ships behind a **per-package enrollment set** — its `files`
list in `eslint.config.mjs` and `packages/parity/eslint/rails-private-jsdoc.config.mjs`, which
must stay in sync. That set is **only-grow**: a package joins once its tags
are burnt down (one story per package under RFC 0121), and no package is ever
removed to turn a red run green.

## Method order in `arel` and `activemodel`

**Working in `arel` or `activemodel`?** `pnpm lint --fix` after step 2 —
`blazetrails/rails-file-structure-method-order` enforces Rails source order
for class members and top-level functions and is autofixable, but it needs
the manifest `pnpm parity:api` builds. Without a compare run it silently
passes everything, then fails in the `Rails API/Test Comparison` CI job.

## The declared type of an exported member

**Changed the declared type of an exported member?** (a narrowed return
type, a removed union arm, a newly typed parameter) Run full-tree
`pnpm lint --fix` and commit the casts it removes. The per-PR Lint job
lints only changed files, so it cannot see the
`@typescript-eslint/no-unnecessary-type-assertion` reports your change
raises elsewhere: trails#8307 made 106 casts redundant and left `main`
red until trails#8316.
Then run `pnpm examples:typecheck`, which type checks the example apps, the
guides and the playground as CI does (~2 minutes after a build).

## `parity:api` and `parity:test` deltas

**`pnpm parity:api` / `pnpm parity:test`** deltas must be non-negative.
Both leave out the files the `unportedFiles` of a package's `parity.config.ts` name (the
root `parity/unscoped.ts` for an entry with no `package`),
and `parity:test` drops the Rails assertions a package's
`parity/assertion-receipts.ts` receipts.

## An unawaited promise

**Left a promise unawaited, or started one in a constructor?**
`pnpm parity:promises` (RFC 0234) counts, per package, the
`@typescript-eslint/no-floating-promises` findings (repo-wide, sources and
tests, `ignoreVoid: false`, so `void <promise>` is one) and the
`blazetrails/constructor-creates-no-promise`,
`blazetrails/no-swallowed-rejection` and
`blazetrails/no-floating-maybe-promise` findings (the last is a dropped
call typed with a thenable union member, such as `PromiseLike<void> | void`,
which upstream skips), and the `@typescript-eslint/no-misused-promises`
findings (RFC 0269: an async function handed to a void-returning slot, a
promise in a condition, a promise spread into an object), against
each package's `parity/promise-count-mark.json` (package-major,
`{ "<pkg>": { "<rule>": n } }`; `scripts`, `website` and `parity` in the
root `parity/promise-count-mark.json`). All five rules are `warn` in
`eslint.config.mjs`; this gate is what reds. It is **only-shrink** with no
reseed: a package absent from the mark is held at 0, a finding converges by
awaiting, returning or handing the promise to a `Thread` (async
`initialize` work moves to `static async new` behind a `protected`
constructor), and `pnpm parity:promises:tighten` writes each mark DOWN
after a convergence.

With no arguments it lints the packages that differ from the merge base with
`origin/main`, uncommitted and untracked files included, and those that depend on
one whose non-test tsconfig differs, `scripts` among them. Its last line says how
many. Name packages to lint those, or pass `--all` to lint every one, which takes
minutes; `:tighten` with no package does too. On a PR, CI measures the same
packages for the PR's diff, and every package when the PR touches the rules, the
lint config, a root tsconfig, the root `package.json`, the lockfile or the root
mark. A local run says so and stays with the narrower set. Small packages are
linted in batches of one process each, as many at once as half of the cores and
the free memory allow.

A PR does not re-measure the dependents of a package whose source it changes, so
a function that starts to return a promise can put a dependent above its mark.
The push to `main` measures every package and fails there. It serves a package
from the counts an earlier push saved while the package, its transitive
`@blazetrails/*` dependencies' sources, the lockfile and the lint config are
unchanged (`packageKeys`, `packages/parity/lib/promise-count.ts`). CI's shards are
`scripts/ci/promise-shards.json`; a package it does not name falls in the last one.

## A committed mark (`pnpm parity:marks`)

Each ratchet gate asks whether its measurement is at or under the committed mark,
so none of them sees the mark itself go up. `pnpm parity:marks` compares every
register in `REGISTERS` (`packages/parity/lib/mark-raises.ts`) with its copy at the
merge-base with `origin/main`, and fails when a counter rose. A lowered counter and a
removed key pass. A new key is a raise from 0 where the gate reads an absent key as 0:
the registers in `ZERO_WITHOUT_A_ROW`, a `call-mismatches-unreviewed` shard, and a
`byFile` row of a package the register already holds. A `byFile` row that takes the count
of one that left is a moved file and passes, and so does a new key of a register whose
gate demands a row for each package. CI runs it in Preflight.

Where the old value was never a measurement, a commit on the branch receipts the
raise, one line each, with the exact new value:

```text
Raises-mark: packages/<pkg>/parity/<gate>-mark.json <key> <new value> <reason>
```

The gate reads the commits since the merge-base only, so a receipt excuses its own
PR and is void once that merges.

A `parity/*-pending.json` register is a list of names. Adding one to a list that is on
`origin/main` is a raise, even when another name leaves.

## A package's type test

Every published package has a type test, `packages/<pkg>/dx-tests/<name>.test-d.ts`, or
its directory name in `parity/type-tests-pending.json`. The list only shrinks, so a new
package lands with a test. `scripts/type-tests/type-tests.test.ts` (in `pnpm guards`)
holds this; the packages with no gem API that an app calls are `TOOLING` in
`scripts/type-tests/type-tests.ts`.

To take a package off the list, add the test and delete the row. Nothing else is needed:
no config block and no tsconfig. Test three to five calls from the first examples in the
gem's README, one or two for a package that apps do not call directly:

- assert each result with `expectTypeOf(…).toEqualTypeOf<…>()`;
- show with `// @ts-expect-error <reason>` that a call Ruby rejects is rejected;
- expect a promise where the port is async and the gem is not.

`pnpm test:types` compiles every such test as one program, against the declarations
`pnpm build` wrote. A test imports a package by name, never its `lib/`. The program is
shared, so a `declare module` or `declare global` in one test is visible to the others.

A test that declares a model goes in `packages/<pkg>/dx-tests/virtualized/`, which
`pnpm test:types:virtualized` compiles with `trails-tsc`, one program per package. A
`db/schema.ts` there is passed as `--schema`.

`pnpm test:types:views` type-checks the views a package compiles into its `dist/`, with
`trails-tsc-views build --check`. `parity/packaged-views-pending.json` lists the packages
whose views have errors; take a package off it when its views have none. `--all` prints the
errors of the listed packages too.

A looseness the test finds is fixed in the declaration, from what the vendored Ruby
accepts and returns. Never narrow a parameter below what Ruby takes.

## Members typed `unknown`

`pnpm parity:types:unknown`, run after `pnpm build`, fails when a declaration file has more
exported functions and public or protected members typed bare `unknown` or
`Promise<unknown>` than it has at the merge base. It reads the emitted `.d.ts`, so removing
an annotation does not lower the count. `--list` prints the count per package, highest
share first.

When it fails, give the member the type the vendored Ruby returns. When Ruby itself does not
know the type, as for a decoded payload, write `@returnsUnknown PERMANENT` in the member's
JSDoc. `@returnsUnknown CONVERGEABLE <story-id>` names the story that will type it. A
receipt of another shape fails, as does one on a member that is not `unknown`.

The same command counts, per declaration file, the exported functions and public members that
take a callback with a parameter typed `never`: directly, as in
`(block: (user: never) => unknown)`, or as an option of an object parameter, as in
`{ with: (value: never) => unknown }` or `{ with(value: never): unknown }`. It fails when a file has more than at the merge base.
TypeScript gives an unannotated callback there a `never` parameter, on which no method can be
called. Aliases are followed within the file and through relative imports, with their type arguments;
an alias from another package or behind `export *` is not, nor is an option of an option. `@internal`, private
and protected members, type-parameter constraints, constructor types, conditional types and
`this: never` do not count.

When it fails, give the callback's parameter the type the vendored Ruby yields. There is no
receipt: a value Ruby itself does not know is `unknown`. To let an app annotate a narrower
type than the declared one, write the callback as a method,
`{ call(user: unknown, auth: Proxy): unknown }["call"]`, whose parameters TypeScript compares
both ways.

It also counts, per declaration file, the option parameters whose type accepts any key and
names none: `Record<string, unknown>`, an index signature alone, `object`, `unknown` and `any`,
written directly, through an alias or in a union. An option parameter is one named `options`,
`opts` or `kwargs`, or ending in one of them in camelCase (`htmlOptions`), on an exported
function, a constructor or a public member. A destructured one counts whatever its pattern
names, because `tsc` keeps the pattern and not the keys. The command fails when a file has more
than at the merge base, and `--list` prints the count per package.

When it fails, name the keys the Ruby method reads in the parameter's type. A hash whose other
keys are still used, as HTML attributes are, keeps them: `{ escape?: boolean } & HtmlAttributes`.
Where there is no key to name, because the keys belong to the app or Ruby reads none that an app
would pass, write `@openOptions <parameter> PERMANENT` in the method's JSDoc.
`@openOptions <parameter> CONVERGEABLE <story-id>` names the story that will type it. A
destructured parameter is named by its rest element, and one with no rest element takes no
receipt. A receipt of another shape fails, as does one for a parameter that is not open.

## A measurement that predates the tree

`parity:api:extra` and `parity:api:extra:gate` refuse a `ts-api.json` extracted from other
sources than the tree's, by the digest recorded beside it, and a `rails-api.json` whose `inputsHash` is not that of this checkout's
lockfile, configs and extractor. The `arms:throws`, `params`, `blocks`, `arity`,
`predicates`, `parents` and `exports` gates refuse an artifact that is
missing, or derived from another `ts-api.json` or `rails-api.json` than this tree's, and print
the command that rewrites it. So do `parity:api:inlined`, `parity:api:returns --gate`,
`parity:api:receipts --gate`, `parity:api:pins`, `parity:api:pins:ledger` and
`parity:api:deps:lint`, for each artifact they read. `parity:api:inlined:fix` leaves the
manifests describing the sources it rewrote, so `parity:api:inlined` runs right after it.
`API_COMPARE_ALLOW_STALE_BUILD=1` measures anyway.

## Hot-path code (`@perf`)

A declaration or arm that exists only for a measured hot path
carries `@perf <measurement> — PERMANENT|CONVERGEABLE <story-id>`, the
measurement the number the bench showed (`100ns`, `2x`, `30%`), so a reader
and a gate can tell it from a deviation a language shortcoming forced.
`blazetrails/perf-tag-placement` holds the shape and reds a tag that
documents no declaration; `stale-story-references` reds one naming a landed
story. `@perf` exempts nothing: it is not a `@noRailsEquivalent`, does not
discharge `@inventedArm` or any call gate, and does not take a declaration
out of the `internal` or extra-surface counts. A module-private helper is
still counted as internal (`extractFileLocalHelpers` marks it so); what
keeps a perf helper out of that count is the `_` prefix
`countTsInternalNames` skips, and the helper carries `@perf` so the prefix
is receipted. The tag goes on the cache machinery itself, not on a
declaration that only bumps it.

## Example apps typecheck (Build & Type Check's `Examples type check` step)

The "Examples type check" step of the `Build & Type Check` CI job runs
`pnpm examples:typecheck`: `pnpm typecheck` in every `examples/*` app whose
`package.json` has a `typecheck` script, then the guides and the playground. On a PR it
runs when:

- the diff touches the examples, the guides, the playground, the checker or
  `browser-runtime`, a private package that publishes its source (`examples_affected`); or
- the published types of a package changed. `pnpm parity:types:unknown:ci` compares the
  emitted declarations and the `package.json` entry points with the base's
  (`changedTypes`, `packages/parity/lib/unknown-count.ts`). Only comments are left out: an
  app calls and overrides `@internal` members, and a `private` one can break it too.

A change to what `trails-tsc`, `tsc-core` or `tse-compiler` emits for an app's own files
changes no declaration, so only the nightly sees it.

The nightly runs it after any change under `packages/`. An app is only an API consumer, so a
type-only break in a package's published surface (an export, a declaration, a writer
type) reds here before an app finds it.

## Bump ledger (`parity:api:pins:ledger`)

RFC 0191 § 3. `vendor/<source>/bump-ledger/pairs/<package>.json` lists the pairs a
`ref` bump drifted or removed. `parity:api:pins` passes a ledgered pair;
`parity:api:pins:ledger` keeps the ledger only-shrink. See CONTRIBUTING.md
§ "Body pins".

**Touched a unit in a bump ledger?** A pair or test with a row in
`vendor/<source>/bump-ledger/pairs/<package>.json` (or `<source>.tests.json`) is
not yet re-verified against the new upstream tree. Re-read the port
against the new body, converge it, and run
`pnpm tsx packages/parity/lib/api-compare/body-pins.ts --pin <ruby-file>`, which deletes
its row; from then every ratchet applies to it at full strength. Never add
a row, and never re-pin a body you did not re-read
([vendor/README.md § "Upgrading a source"](vendor/README.md#upgrading-a-source-bumping-ref)).

## The local check (`pnpm parity:changed`)

**`pnpm parity:changed`** is the optional one-command local check: it runs the
comparison gate stack (`pnpm parity:comparison --package <unit>`) scoped to each changed package (~20–30s each, a
quarter of the cores' worth at once; `--jobs=<n>` sets it). When
`ruby-compat` or `activesupport` changed, `--full` adds the unscoped
`pnpm parity:api` compare and, on its manifests, the dead-port gate, which can tell a stale
mark only on the whole tree; it does not run the rest of the gate stack unscoped. When `ruby-compat`
changed, `--full` also runs the CI checks outside the stack that such a change can red:
`parity:api:extra` and `parity:api:extra:gate` over every package,
`parity:promises`, and, after a `pnpm build`, the [size and boot-graph
checks](#package-size-and-boot-graph).
The receipt audit and the naming-shape gate run with it, and so do the count gates of CI's Preflight job,
also when only a file outside the packages changed. `parity:api:sends` (literal-name `rbFSend` calls),
`parity:types:casts` and `parity:marks` compare the whole tree with the merge base, and
`parity:import-cycles` holds it to `parity/import-cycles-mark.json`. `parity:lint:counts`, which CI's lint
job runs, holds each changed file's ESLint counts to the merge base; `no-double-cast` there counts
`as unknown as` and a cast to `never`, `never[]` or `Record<K, never>` in a package's `lib/` and in the
`app/`, `config/`, `lib/` and `electron/` of each app under `examples/`, views (`.tse`) included and tests not counted. The other Preflight checks are
not run: `pnpm guards` covers the hand-kept lists, and the pre-push hook the typecheck. The pre-push hook
stops a push whose tree fails `pnpm typecheck`; it does not need a `parity:changed` pass.
CI's comparison job, which a draft PR runs too, decides. A rerun skips a unit whose
recorded pass still holds, and starts with the units a gate of their own failed last
time. When one of those gates fails again the run ends there and says how many steps did
not run; another failure does not end it. `--force` reruns every unit, in the usual order.

A failed run ends with each gate that failed, its first five failing rows and the
command that reruns that gate with only the gates it reads
(`pnpm exec parity comparison --package <unit> --only=<gate>`). A gate an
earlier failure skipped is only counted. The full output is in
`packages/parity/lib/output/changed/parity-changed.log`.

`pnpm parity:comparison` with no package runs the whole stack. Its gates are
`GATES` in `packages/parity/lib/comparison.ts`. A gate added to `ci.yml`'s
`rails-comparison` job is added there too, or named with its reason in
`packages/parity/test/comparison.test.ts`. CI's scoped job runs
`parity comparison` once, with a `--package <unit>` for each unit in its scope: each unit's
gates run in turn, then `dead-ports`, `reasons` and `legacy` once for all of them.

The daily `Scoped verdicts` workflow runs `pnpm parity:comparison:scopes`, which fails
on a finding that a unit's scoped run has and the whole run lacks, or the reverse.
A disagreement is fixed in the gate. Until then its story is listed in
`parity/scoped-verdicts-mark.json`, whose rows only shrink: an added one needs a
[`Raises-mark:` receipt](#a-committed-mark-pnpm-paritymarks).

Off CI, `parity:api`, every gate that regenerates its manifests through it,
`parity:api:naming-shape` when it has a changed file to label or runs with `--list`, and `parity:changed`
when it has a unit to run, run the type build (`pnpm typecheck`) first when a `dist` is
stale or missing, and stop on its errors. With `CI` set a stale `dist` stops the command
instead.

A change no gate can read is inert (`packages/parity/lib/inert.ts`): any Markdown
file, and an edit to a TypeScript file that only rewrites a Markdown citation, or a
comment on lines of its own between two statements or class members, with no kept
tag or directive beside it. A unit with inert changes only is not run, and
leaves every recorded pass standing.

## Package size and boot graph

CI's Build & Type Check job runs these on the build, so run `pnpm build` first.

- `pnpm tsx scripts/package-size/measure.ts` fails when a package's tarball, unpacked
  size or file count, or the bundle of `Base`, is more than 1% above its row in
  `scripts/package-size/baseline.json`. Shrink it, or raise that one row by hand with a
  `reason`; `--tighten` only lowers rows. The bundle of `Base` is built with
  `--splitting`, and its rows count the chunks that load with its entry, by a static import
  or a top-level `await import()`. A module only an `import()` inside a function reaches is
  free until something imports it statically. A database driver that loads with `Base` fails
  whatever its size.
- `pnpm tsx scripts/package-size/bundle-smoke.ts` fails when an app bundled with
  `--minify` no longer runs, as when a `sideEffects` array drops a module it needs.
- `pnpm tsx scripts/package-size/consumer-types.ts` fails when a file that a package's
  `exports` let an app import does not compile with `skipLibCheck: false`, alone or beside
  every other package. It also fails when that file, or one it imports, names a module the
  `package.json` does not declare or a path outside the package. It prints the exports it
  does not check. A package whose declarations name a Node builtin module, or a global only
  Node has such as `Buffer`, declares `"@types/node": "^26.0.0"` as an optional peer, and no
  other package does. Fix the declaration, or declare the module: a dependency where
  the package needs it, an optional peer where only its types or one entry point do.
- `pnpm tsx scripts/boot-graph/measure.mts` fails when the example app loads more
  `ruby-compat` modules at boot than `scripts/boot-graph/baseline.json` allows, when a
  mark in it rises, or when `scc-map.json` is stale. `--write` updates the map and the
  counts, and never raises a mark
  ([README](../scripts/boot-graph/README.md)).

## What the pre-commit hook regenerates

The pre-commit hook regenerates and stages what a commit's inputs feed: the
constant tables and `constant-residue.json`, `docs/ruby-ts-conventions.md`, and
`papers.lock.json` / `LICENSES.md`. A generator that fails stops the commit and
names its command.

## Hand-kept lists (`pnpm guards`)

`pnpm guards` runs the tests named in `packages/parity/lib/guards.json`: each one
compares a hand-kept list with the tree. A test that guards a new list goes in
that file.

These are read from the tree, so a new package or file needs no row: the api-compare and
test-compare package lists in `vendor/sources.test.ts`, the `<gate>-mark.json` files in a
package's `parity/` directory, the packages `parity:api:calls:ruby-compat` covers, and every
`parity/assertion-receipts.ts`, whose exports are named for the package they cover.

These cannot be derived, because each row records a decision or text the tree does
not hold:

| List                                                               | What a row decides                                       |
| ------------------------------------------------------------------ | -------------------------------------------------------- |
| `ci.yml`'s vitest filters, and `KNOWN_UNRUN`                       | which job runs a suite, or why none does                 |
| `scripts/ci/repo-checks-suites.json`                               | whether a suite reads the package tree or tests its tool |
| `SCOPED_COMPARISON_SKIPS`, and the bump dry run's step lists       | why a comparison script does not run there               |
| `sideEffects` in a package's `package.json`                        | which modules a bundler must keep                        |
| `API_FRAMEWORKS` (website)                                         | where a package sits in the API reference                |
| A counterpart or a "trails only" row in `package-summary.ts`       | which gem a package ports                                |
| `vendor/sources.ts`, with its lock entry and `package.json` mirror | which upstream ref is ported                             |
| The unported-files rows, and the i18n file list                    | why a Ruby file is not ported                            |
| `exempt` and `extraSurface` in a package's `parity.config.ts`      | that a package's rows were converged before it joined    |
| The MySQL grants                                                   | which database names CI may create                       |
| `build:templates` in the root `package.json`                       | the order the template builds run in                     |
