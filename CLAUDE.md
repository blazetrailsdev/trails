# trails — Claude guide

Rules that bind only inside one package live in its `packages/<pkg>/CLAUDE.md`,
cited as `packages/<pkg>/CLAUDE.md, "Section title"`. See also:

- [CONTRIBUTING.md](CONTRIBUTING.md): working principles, the `@internal` JSDoc
  convention, how progress is measured.
- [README.md](README.md): project overview, package list, and the `declare` /
  associations / enums / schema reference.
- [docs/claude-md-decision-history.md](docs/claude-md-decision-history.md): the
  history behind each ratified decision.

## Fidelity is the job

trails re-implements Rails; it is not a library inspired by it. Write a file with
a Rails counterpart as close to the Ruby as TypeScript allows. The bar is **"would
a Rails dev recognize this as the same method"**, not "does it pass the tests".
Mirror, method by method and line by line:

- **Names.** Every method, class, module, constant, field and file path is the
  Rails name translated by
  [docs/ruby-ts-conventions.md](docs/ruby-ts-conventions.md), the generated table
  `parity:api` matches on. Read it _before_ you pick a name: a name it does not
  produce is a bug, not a preference. Every gate holds every package its own
  `parity.config.ts` does not `exempt`.
- **Casing is translated, never mirrored.** camelCase for code identifiers and
  option keys; kebab-case for names a user or file sees (generator namespaces,
  file and directory names, CLI tokens, locale and lookup keys):
  `scaffold_controller` is `scaffold-controller`, `test_unit:model` is
  `test-unit:model`. A casing-only difference is not a deviation: never receipt,
  baseline or file it, and close a story proposing snake_case "like Rails" as
  `FALSIFIED:`.
- **Locals and parameters** keep the Rails identifier, camelCased (`stmt`, not
  `statement`; `klass`, not `modelClass`), and parameters keep Rails' order and
  defaults.
- **Control flow.** Same branches, order, guards and early returns. Do not
  collapse branches, invert a guard, reorder side-effect-free calls, or drop a
  check you believe is unreachable.
- **Decomposition.** One Rails method is one TS method. Extract the private
  helpers Rails extracts, under the Rails name; inline what Rails inlines.
- **No extra abstraction.** No helper, wrapper, indirection layer or "cleaner"
  rewrite Rails does not have. The only sanctioned exception carries a
  `@noRailsEquivalent` JSDoc tag.
- **Receipts** have exactly two shapes and no prose: `PERMANENT`, or
  `CONVERGEABLE <story-id>`, where the story is the receipt.
- **Errors.** Same class, same message string, same raise site.
- **Speed.** Code that exists only for a measured hot path carries
  `@perf <measurement> — PERMANENT|CONVERGEABLE <story-id>` with the benched
  number (`100ns`, `2x`, `30%`). It exempts nothing
  ([contract](docs/parity-gates.md#hot-path-code-perf)).

**Only a genuine TypeScript language shortcoming can justify a deviation**, and
only after you have tried to disprove it. Even then, converge the shape as far as
the language allows, keep the Rails name, and justify it **at the call site**,
not in the PR body. "Cleaner in TS", "more idiomatic", "the tests pass either
way" and "the rest of the file does it" are not shortcomings. The settled
workarounds:

- An async Ruby `x=` is a `setX()` method (a TS `set` accessor can't be awaited).
- `include SomeModule` is `include()` / `Included<>` from
  `@blazetrails/activesupport`, or `this`-typed functions assigned to the class,
  so the code stays in the Rails file at the Rails name
  (docs/porting/modules.md § "Module mixins").
- `obj.clone` / `obj.dup` is `rbObjClone(obj)` / `rbObjDup(obj)` from
  `@blazetrails/ruby-compat`, which dispatch `initializeClone` /
  `initializeDup` (else `initializeCopy`). Never open-code `Object.create` plus a
  copy at a call site.
- Kwargs, blocks and `method_missing` each have a settled trails idiom: find it
  and use it.

### A documented deviation is debt, not permission

Every deviation register is a **burndown ledger**, not a settled decision: the
`call-mismatches-exclude` baselines, `@noRailsEquivalent`, `@missingRailsCall`,
`SKIP_GROUPS`, the bump ledger
(`vendor/<source>/bump-ledger/pairs/<package>.json`), and the deviation stories
in a package RFC or a `<package>-surfaced-deviations` bucket.
[docs/infrastructure/curation-register-split.md](docs/infrastructure/curation-register-split.md)
says which are JSDoc tags and which are JSON.

- **Converge a deviation you find next to your work; never match or copy it.** If
  it is out of scope, file it (`tasks new <rfc> <slug> --body-file <path>`) with
  the Rails `file:line`.
- **Never widen an allowlist to cover new work.** Baselines only shrink.
- **A deviation-convergence story always converges.** Do not close one with a
  better justification, a broader baseline reason, or a move to another register.
- **`tasks block` is for a wait that can end**: another story (prefer a `deps`
  edge), an unported package, an upstream release, an operator decision. Name it.
- **A story that can never converge is closed, not blocked**: once the limit is
  ratified in this file or ruled on by the operator, and its receipts in the code
  are `PERMANENT`, `tasks close` it with a reason that starts `PERMANENT:` and
  stands alone. A story whose premise or acceptance criteria were wrong closes
  `FALSIFIED:`. Both are rare, and "it would be a bigger diff" is neither.

### Ruby idioms that do not translate literally

These are the recurring silent-divergence traps. Check each one whenever you
port a body:

- **Truthiness.** Ruby's `if x` is false only for `nil`/`false`. `Boolean(x)`
  and `if (x)` are also false for `0`, `""`, and `NaN`. Port `if x` as
  `x != null && x !== false` — or just `x != null` once you have checked the
  value can't be a boolean — never as a bare truthiness test unless you have
  checked it can't be `0`/`""` either.
- **`fetch` vs `??`.** `h.fetch(:k, default)` returns the _stored_ value
  whenever the key exists — including a stored `nil` or `false`. `h.k ?? default`
  substitutes the default for `null`/`undefined`. They differ, and Rails
  relation readers depend on the difference. Its two-argument arm on a plain
  object with a literal key is `Object.hasOwn(h, "k") ? h.k : default`; every
  other `fetch` is ruby-compat's `fetch` (see the next bullet).
- **Native first (RFC 0194).** Every ruby-compat helper follows one rule:
  write the native JS form wherever behavior at the call site is identical,
  and keep the helper only where it dispatches or where semantics observably
  differ. "Dispatches" means the receiver may be a `Map` / `Hash`, the
  receiver answers the call itself (`isEmpty`, `fetch`, `isRespondTo`), or
  the name is computed. Where the form is identical the helper is not
  optional but wrong, and
  `ruby-compat-native-required` (`eslint/ruby-compat-native-required.mjs`)
  reports the helpers listed in its only-grow
  `ruby-compat-native-required.json` called on an Array, `string`, `number`
  or plain object. The Hash table and the Array / String / Enumerable table
  below are this rule applied.
- **Hash calls on a plain object.** Where the receiver is a plain object, write
  the JS form and not the ruby-compat helper. The call gates credit the form on
  the receiver Rails names, and `parity:api:calls:args` checks a literal key.

  | Ruby                              | Native form                               | Keeps the helper where                                                                                                    |
  | --------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
  | `h.key?(:k)` / `has_key?`         | `"k" in h`; `Object.hasOwn(h, k)`         | the object can hold `{ k: undefined }` for an absent keyword                                                              |
  | `h[k]` / `h[k] = v`               | `h[k]` / `h[k] = v`                       | a miss must read `null`; `k` is caller-supplied (`"__proto__"`, an `Object.prototype` name); a test asserts `FrozenError` |
  | `h.delete(:k)`                    | `delete h.k`                              | the removed value is used, or a block is passed                                                                           |
  | `h.merge!(other)` / `update`      | `Object.assign(h, other)`                 | a conflict block is passed; `other` may be a `Map` or `Hash`                                                              |
  | `h.merge(other)`                  | `{ ...h, ...other }`                      | a conflict block is passed; the result must have no prototype; `other` may be a `Map` or `Hash`                           |
  | `h.each_pair { \|k, v\| }`        | `for (const [k, v] of Object.entries(h))` | the call's return value is used                                                                                           |
  | `h.fetch(:k, default)`            | `Object.hasOwn(h, "k") ? h.k : default`   | the key is computed; one argument (`KeyError`) or a block is passed                                                       |
  | `delete_if`, `keep_if`, `replace` | none                                      | always                                                                                                                    |

  `in` is for a literal key that is not an `Object.prototype` member name;
  a computed or caller-supplied key is `Object.hasOwn(h, k)`, since `in` walks
  the prototype chain and `"toString" in options` is true. Every row also keeps
  the helper where the receiver may be a `Map`, a `Hash`, or an object that
  answers the call itself (`isKey`, `get`, `set`, `each`), because the helper
  dispatches and the form does not. A member call (`headers.hasKey(k)` for
  `Rack::Headers#key?`) is a ported Rails method, not a helper, and stays.

- **Array, String and Enumerable calls on a native value.** The same rule,
  for the receivers JS already has. `ruby-compat-native-required` enforces
  each row once its sweep adds the helper to the JSON list; until then it
  is enforced by review.

  | Ruby                               | Native form                            | Keeps the helper where                                                        |
  | ---------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------- |
  | `a.first` / `a.last` (no argument) | `a[0] ?? null` / `a.at(-1) ?? null`    | the receiver may be an Enumerable or a `Range`; a count argument is passed    |
  | `a.include?(x)`                    | `a.includes(x)`                        | equality must be Ruby `==` (`rbEqual`) on objects, not `SameValueZero`        |
  | `a.map` / `a.select` / `a.reject`  | `a.map` / `a.filter` / `!` in filter   | the block result is read with Ruby truthiness (`0`, `""` are truthy in Ruby)  |
  | `a.join(sep)`                      | `a.join(sep)`                          | an element is a nested Array: Ruby joins it with `sep`, JS with `","`         |
  | `a.compact`                        | `a.filter((x) => x != null)`           | the in-place `compact!` and its `nil`-when-unchanged result                   |
  | `a.each_with_index`                | `a.forEach((x, i) => …)` / `entries`   | the receiver may be any `each` receiver, or the enumerator result is used     |
  | `s.start_with?` / `s.end_with?`    | `startsWith` / `endsWith`              | a Regexp or several prefixes are passed                                       |
  | `s.include?(t)`                    | `s.includes(t)`                        | never, on a `string` receiver                                                 |
  | `s.strip` / `upcase` / `downcase`  | `trim` / `toUpperCase` / `toLowerCase` | Ruby's whitespace set (`strip` keeps `\u00A0`) or ASCII-only case mapping     |
  | `s.split(sep)`                     | `s.split(sep)`                         | trailing empty fields are dropped, a limit is passed, or `sep` is `nil`/`" "` |

  Enumerable helpers are free functions taking the receiver first,
  `partition(enum, fn)`, never a method spliced onto `Array.prototype`. Keep
  one only where the receiver is not an Array (`each` receiver, `Range`,
  `Set`) or where it reads its block with Ruby truthiness.

- **`present?` / `blank?` / `presence`.** Use the ActiveSupport analogues, not
  `!!x` or `x?.length`. `" "` is blank in Ruby and truthy in JS.
- **kwargs.** A TS default parameter swallows an explicitly-passed `undefined`,
  so a caller forwarding an absent kwarg silently gets the default where Ruby
  would have seen `nil`. Match Ruby's kwarg semantics explicitly when it matters.
- **An optional positional before trailing options or a block.** Ruby tells
  `has_many(name, scope = nil, **options)` apart by syntax; JS has only
  position. Keep every Rails parameter in its own slot, with the Rails default
  (`scope = null`). Where the skipped positional and the options hash are told
  apart by type (a callable or `nil` against a plain object), the method may
  take the options in the positional's slot and move them across at the top of
  its body, as Ruby's signature does, so `hasMany("posts", { dependent:
"destroy" })` keeps working. Where they cannot be told apart (both hashes,
  both strings), the caller passes `undefined` for the skipped positional:
  `removeForeignKey("astronauts", undefined, { column: "rocket_id" })`,
  `withExampleTable(connection, "ex", undefined, block)`. The move-across lives
  in the method whose Ruby signature does the split, never in a helper it
  calls.
- **Predicates.** A Ruby predicate returns a value, not necessarily a boolean;
  a value-returning predicate ported as a `boolean` breaks every call site that
  used the value.
- **Bang methods** raise; the non-bang form returns falsy. Port both arms.
- **`symbolize_keys` on an option hash.** A JS object has one key type, so an
  option hash Rails normalizes with `symbolize_keys` stays bare-keyed, keyed by
  the camelCase spelling of the Symbol's name (`:only_path` is `onlyPath`), and
  the call is omitted (RFC 0149). Call `symbolizeKeys` only where Symbol-ness
  is observable: the hash is rendered by `inspect` / `rbInspect`, control flow
  turns on `Symbol === key`, or it meets a hash already carrying `":name"`
  keys. `symbolize_keys` is in `NO_JS_CALL_FORM`, so the call gate will not
  catch a wrong omission. Check these three cases yourself.
- **A Ruby Hash is a plain object unless it needs a `Hash` feature.** The
  features, each with its MRI citation, are in
  [packages/ruby-compat/README.md](packages/ruby-compat/README.md#when-a-ruby-hash-is-a-hash-and-when-it-is-an-object).
- **Symbols vs strings.** Where Rails accepts a Symbol _or_ a String, port both
  arms — dropping the string arm is a common silent gap.
- **A Ruby Symbol is a JS string, never a JS `Symbol`**, except in a data
  position (RFC 0466). The spelling follows the position:

  | Position                                                                                           | Spelling             | Example                                                                                  |
  | -------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------- |
  | **Name, option key, closed option value**: Ruby does not tell a Symbol from a String               | bare string          | `hasMany("posts", { dependent: "destroy" })`                                             |
  | **Code-only**: Ruby tells them apart (`Symbol === x`), and a developer writes the value            | `":name"`            | `beforeAction(":requireLogin")`                                                          |
  | **Data**: Ruby tells them apart, and the value can come from a user, a file, a queue or a database | `Symbol.for("name")` | `xml.rdf(Symbol.for("RDF"))` is `<rdf:RDF/>`; `xml.title(":hi")` is `<title>:hi</title>` |

  In a code-only position the leading colon is the discriminator Ruby gets from
  the type, and `.slice(1)` is the name. In a data position the type decides and
  never the content: the Symbol arm is `typeof x === "symbol"`, its name is
  `x.description`, and every string takes the String arm, `":)"` included. A
  Symbol key there is a JS symbol key of a ruby-compat `Hash`; a plain object's
  keys are Strings. A value that crosses from a code-only position into data is
  converted where it crosses. Elsewhere, a JS `Symbol` is only a private key or
  a brand.

- **Minitest assertions.** A Minitest built-in (`assert_equal`, `assert_nil`,
  `assert_predicate`, …) ports as a Vitest `expect` by the table in
  [CONTRIBUTING.md § "Porting a Minitest assertion"](CONTRIBUTING.md#porting-a-minitest-assertion):
  the built-in matcher by default, and a `@blazetrails/vitest-matchers` matcher
  only where the built-in gives the wrong result for the value under test
  (`toBeTruthy` on a value that can be `0` or `""`).

If you find a new instance, file it against the best-fit active RFC, else the
package RFC of the package it is about, and never a retired RFC (0023, 0141,
0142, 0154, 0158, 0189). The package RFC is the RFC with `status: backlog` in
`rfcs/<number>-<package>`. Find it with this command, in bash from your
worktree:

```bash
grep -l '^status: backlog' "$(tasks where | sed -n 's/^tasks dir: *//p')"/rfcs/????-<package>/README.md
```

A package RFC's stories are spawned by hand and never enter the ready queue.
RFC `0082-ruby-ts-idiom-conversion-classes` in the tasks repo enumerates these
as convergence classes.

## Workflow

**Set up**

- Make every change in a worktree from `scripts/start-worktree.sh`; the default
  worktree is the user's.
- Do NOT use subagents unless explicitly requested.
- Node and pnpm come from `.tool-versions`, exported to every Bash call by
  `.claude/hooks/session-env.sh`. In another repo, run
  `env -u ASDF_NODEJS_VERSION -u ASDF_PNPM_VERSION <command>` to use that repo's
  pins. Never put an `~/.asdf/installs/...` path on `PATH`.
- Run a workspace tool with `pnpm exec <tool>` or its `pnpm <script>`, never
  `npx`, which can install the registry's latest version.

**Read Rails first**

- The source of truth is vendored at `vendor/rails/` (refresh with
  `pnpm vendor:fetch` from the main worktree; bump a `ref` by
  [vendor/README.md § "Upgrading a source"](vendor/README.md#upgrading-a-source-bumping-ref)).
  Read the Rails code and test there before porting or fixing anything.
  `pnpm rails:find <query>` maps a trails test, method or constant name to its
  Rails `file:line`.
- A `vendor/<source>/…` citation names its version (`vendor/rails/v8.1.4.1/…`).
  `pnpm vendor:recite` rewrites a stale one, and CI fails on any it would rewrite.
- Before you invent a spelling for a Ruby name, check
  [docs/ruby-ts-conventions.md](docs/ruby-ts-conventions.md) (generated: change
  the rule in `packages/app-parity/lib/conventions.ts`,
  `packages/parity/lib/conventions.ts` or `parity/conventions.ts`, never the doc) and `SKIP_GROUPS` / `SCOPED_SKIP_GROUPS` in
  `parity/conventions.ts`, the members deliberately not mirrored.

**Write**

- Write no prose comments, Rails' own comments and `.rb:LINE` citations included.
  `blazetrails/no-freeform-comments`
  (`packages/parity/eslint/no-freeform-comments.mjs`) deletes every comment
  except a JSDoc tag in `KEPT_TAG_NAMES` with its receipt, a directive
  `DIRECTIVE_RE` matches (`eslint-*`, `@ts-*`, `boundary:`, `PERMANENT-SKIP:`,
  `BLOCKED:`, …), and a `vendor/ruby/<file>:<line>` citation. In the trees
  `eslint.config.mjs` excludes from it (`scripts/`, `eslint/`,
  `packages/parity/`, `packages/website/`, `examples/`, root configs; not the
  files in `sweptFilesInsideUnsweptTrees`), comment only context the code cannot
  show, never to narrate a line.
- Prefer small, focused modules. No empty stubs, placeholder interfaces or files.
- The compiler is TypeScript 7.1. A bare `typescript` import is only a version
  string: package code uses `typescript/*`, and a tool that parses uses
  `packages/parity/lib/parse-source.ts`. `trails-tsc` and the tools not yet ported
  use the `typescript-5` alias; a lint rule that reads the checker uses
  `typescript-6`.

**Test**

- Tests live in `packages/<pkg>/test/`, laid out as the upstream gem's `test/`.
- **NEVER rename or reword a test name**: `parity:test` matches on it. If the
  behavior does not match the name, read the Rails test and fix the
  implementation. Only the token renames in
  [docs/ruby-ts-conventions.md](docs/ruby-ts-conventions.md) apply: `erb` is
  `tse` everywhere, `describe` / `it` strings included, except where text quotes
  the Ruby side; `rails` is `trails` (`it("trails env is dev")`), except in a
  test about real Rails interop.
- **Canonical tables only.** An AR test gets its schema and fixtures through
  `fixtures({ ... })`, or `loadCanonicalSchema` (`support/canonical-schema.ts`)
  for lower-level setup. Never declare a table inline, invent a table name, or
  use the retired `defineSchema`.
- Table, column, model and fixture names match Rails exactly. In
  `packages/activerecord/test/`, `support/test-schema.ts`, `models/` and
  `fixtures/` mirror `schema/schema.rb`, `models/` and `fixtures/` of
  `vendor/rails/v8.1.4.1/activerecord/test/`. Use those models and fixtures: never
  make up a model, a fixture row, or a table or column `schema.rb` lacks. Add what
  the canonical schema is missing from `schema.rb`.
- Do NOT run a whole suite locally (`pnpm test`, `pnpm -r test`,
  `pnpm --filter activerecord test`). Run the files you touched:
  `pnpm vitest run <file>` or `pnpm vitest run -t "<name>"`.

**Ship**

- [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/). No
  `Co-Authored-By` line in a commit, no "Generated with Claude Code" line in a PR.
- Open PRs in **draft**, then run `/link` with the PR number: reviews (under
  `~/.btwhooks/data/github/blazetrailsdev/trails/$PR`) and CI failures arrive in
  this pane.
- **Do NOT poll for CI results.** Only failures are reported: silence means CI
  passed.
- **Push once per review round**, not per commit: every push starts a full CI run
  and cancels the last one. Before it, run lint, `pnpm typecheck`, the tests you
  touched, and steps 7, 12 and 13 below where they apply.
- A draft runs light CI only, so a green `CI (draft)` has not run the test suites.
  Mark the PR ready for review to run them. The `run-full-ci` label runs them and
  the adapter lanes on a draft, only for a PR that changes the CI workflow itself
  (`.github/workflows/ci.yml`, `.github/actions/`, `scripts/ci/plan.mjs`). A diff
  that touches adapter paths, or the `run-db-adapters` label, runs the SQLite and
  PG lanes on a draft, and MariaDB on any PR; a release PR runs everything above.
- **Size.** The LOC ceiling is the number in your prompt's "Hard rules" block;
  with no such prompt, keep the PR small and ask before opening a big one. It
  counts additions plus deletions, tests and fixtures included; lockfiles,
  snapshots, generated parity fixtures, the generated locale modules under
  `packages/{trails-i18n,devise-i18n}/lib/rails/` and docs-only changes (`.md`)
  are exempt.
- **One story, one PR, from `main`.** Never stack PRs or fan out into siblings.
  Ship the part that fits and file the rest with
  `tasks new <rfc> <slug> --body-file <path>`, its `## Context` carrying the
  trails/Rails `file:line` you just read and its `## Acceptance criteria` (a
  title-only stub is refused). The only exception is one mechanical rename,
  noted in the PR body. Split PRs touch non-overlapping files; if order matters,
  wait for the first to merge and branch from updated `main`.
- Do NOT reply to PR comments: reviewers cannot see replies. Change the code or
  the PR description, or ask the user.

### Task state vs. task prose

Pick work with `tasks ready` / `next-bundle` / `claim`, never from docs. Call
`tasks` bare, not through `pnpm`; it acts on your cwd's `tasks/` symlink (see
`tasks where`). Fix CLI bugs in the tasks repo, not here. Every story field has
one authority (`DB_OWNED` in its `src/ingest.ts` wins over this table):

| Owner        | Fields                                                                                    | Changed by                     |
| ------------ | ----------------------------------------------------------------------------------------- | ------------------------------ |
| **Markdown** | `title`, `rfc`, `cluster`, `deps`, `deps-rfc`, `est-loc`, `packages`, body prose          | edit the file, open a PR       |
| **Database** | `status`, `pr`, `claim`, `assignee`, `blocked-by`, `closed-reason`, `priority`, `updated` | a `tasks` verb — never by hand |

- **What the work IS is markdown.** Wire dependencies with `tasks set-deps`
  (`<id> <csv>`, or `--add` / `--remove`; `tasks set-deps-rfc` for `deps-rfc`),
  not by hand.
- **What HAPPENED to it is a verb**: `tasks claim <id>` (`--assignee <name>`),
  `in-progress <id> --pr trails#N`, `done <id> --pr trails#N` (always `repo#N`),
  `block <id> <reason>`, `close <id> <reason>`, `priority <id> <n>`,
  `status-set <id> <status>` for anything else.
- **Never hand-edit a DB-owned field**: ingest skips it, so `status: done` in a
  file marks nothing done, and CI reds it.
- **Create a story only with `tasks new`**, which commits and ingests it. The
  `status:` in a new file is a birth seed, ignored by every later ingest.
- **The DB is shared by every worktree and agent**, and the read verbs answer from
  it, not your branch. `tasks ingest` publishes main's markdown into it: to check
  that a branch's stories parse, use `tasks show` / `tasks list` /
  `pnpm validate` in the tasks worktree.

## Before you open the PR

Each step is a contract your diff must meet. CI runs the `parity:*` gates that check
steps 2-10 on every push, drafts included: do not run them as a matter of course before
a push. Run one to reproduce a failure CI reported, or before you baseline, tighten or
receipt a row, after reading the step's linked contract. Write only `parity:*` script names, never the deprecated
`api:*` / `test:compare` / `test:assertions:*` aliases.

Every ratchet is **only-shrink**: fix the code, never the mark. Delete a converged
row by hand, narrow its mark with the gate's `:tighten` command, and never reseed
(`--write`). `pnpm parity:marks` fails on a mark that [rose](docs/parity-gates.md#a-committed-mark-pnpm-paritymarks).

1. **[Size](docs/parity-gates.md#size)** is within the LOC ceiling.
2. **[Ported method body](docs/parity-gates.md#a-ported-method-body)**: `pnpm parity:api:calls`, `pnpm parity:api:calls:args`. A row **you** add needs a real `reason`; a `naming` row is never baselined; an arm or call your body ADDS is converged or receipted (`@inventedArm`); `@inlinedFrom` tags pass `pnpm parity:api:inlined`.
3. **[Signature, predicate, visibility, name shape](docs/parity-gates.md#a-signature)**: `pnpm parity:api:params`, `pnpm parity:api:arity`, `pnpm parity:api:predicates`, `pnpm parity:api:visibility`, `pnpm parity:api:naming-shape`.
4. **[Public name](docs/parity-gates.md#a-public-name)**: `pnpm parity:api:extra --package <pkg>`, `pnpm parity:api:extra:gate`. Delete, fold in or receipt; never allowlist or un-pin.
5. **[`@internal` tag](docs/parity-gates.md#an-internal-tag)**: required where Rails is private on every host; elsewhere it needs a `@noRailsEquivalent` receipt.
6. **[`arel` or `activemodel`](docs/parity-gates.md#method-order-in-arel-and-activemodel)**: `pnpm lint --fix`, after step 2.
7. **[Declared type of an exported member](docs/parity-gates.md#the-declared-type-of-an-exported-member)**: full-tree `pnpm lint --fix`, then `pnpm examples:typecheck`.
8. **[Deltas](docs/parity-gates.md#parityapi-and-paritytest-deltas)** of `pnpm parity:api` and `pnpm parity:test` are non-negative.
9. **[Unawaited promise](docs/parity-gates.md#an-unawaited-promise)**: `pnpm parity:promises`.
10. **[Bump-ledger row](docs/parity-gates.md#bump-ledger-parityapipinsledger)**: re-read and converge the port, then `--pin`; never add a row.
11. **[`pnpm parity:changed`](docs/parity-gates.md#the-local-check-pnpm-paritychanged)** is optional too: it bundles the comparison gates, to reproduce a failure CI reported. Add `--full` when `ruby-compat` or `activesupport` changed. The pre-push hook requires only `pnpm typecheck`.
12. **[Package size and boot graph](docs/parity-gates.md#package-size-and-boot-graph)**, after `pnpm build`, when a package's shipped code or an import edge changed: `pnpm tsx scripts/package-size/measure.ts`, `pnpm tsx scripts/package-size/bundle-smoke.ts`, `pnpm tsx scripts/package-size/consumer-types.ts`, `pnpm tsx scripts/boot-graph/measure.mts`. Step 11's `--full` runs all four when `ruby-compat` changed.
13. **[`pnpm guards`](docs/parity-gates.md#hand-kept-lists-pnpm-guards)** after adding a package, test file, script or CI job.

The pre-commit hook
[regenerates generated files](docs/parity-gates.md#what-the-pre-commit-hook-regenerates);
a failing generator stops the commit and names its command.

## Index

Porting mechanisms, platform limits and scoping decisions live outside this
file. Read the one a task or a citation names.

- [Module mixins (Ruby `include` → TypeScript)](docs/porting/modules.md#module-mixins-ruby-include--typescript)
- [A module's `initialize` is inlined into the constructor (`@inlinedFrom`)](docs/porting/modules.md#a-modules-initialize-is-inlined-into-the-constructor-inlinedfrom)
- [Generated attribute readers are properties (`define_method_attribute`)](docs/porting/attribute-readers.md#generated-attribute-readers-are-properties-define_method_attribute)
- [A `?` or `_` in a name (RFC 0208)](docs/porting/naming-shape.md#a--or-_-in-a-name-rfc-0208)
- [Override arity (Ruby does not check it; TypeScript does)](docs/porting/override-arity.md#override-arity-ruby-does-not-check-it-typescript-does)
- [Call-time constant resolution (Ruby autoload → ES imports)](docs/porting/constant-resolution.md#call-time-constant-resolution-ruby-autoload--es-imports)
- [Every promise has an owner; async `initialize` is an awaited `static new` (RFC 0234)](docs/porting/promises.md#every-promise-has-an-owner-async-initialize-is-an-awaited-static-new-rfc-0234)
- [A thread-local block stack forks per async block (`IsolatedExecutionState.fork`)](docs/porting/promises.md#a-thread-local-block-stack-forks-per-async-block-isolatedexecutionstatefork)
- [A block that may return a promise is checked inline (`instanceof Promise`)](docs/porting/promises.md#a-block-that-may-return-a-promise-is-checked-inline-instanceof-promise)
- [An error subscriber may be async, and `report` is then awaited (`ErrorReporter#report`)](docs/porting/promises.md#an-error-subscriber-may-be-async-errorreporterreport)
- [A `direct` block may be async (`CustomUrlHelper#call`)](docs/porting/promises.md#a-direct-block-may-be-async-customurlhelpercall)
- [Method visibility is compile-time only (`Module#private`, `basic_obj_respond_to`'s `pub`)](docs/porting/visibility.md#method-visibility-is-compile-time-only-moduleprivate-basic_obj_respond_tos-pub)
- [Ruby Strings are JS string primitives (no mutable String carrier)](docs/porting/strings.md#ruby-strings-are-js-string-primitives-no-mutable-string-carrier)
- [A Ruby `::Date` value is a `Temporal.PlainDate` (`Date.parse`, `Date.today`, `to_date`)](docs/porting/dates.md#a-ruby-date-value-is-a-temporalplaindate-dateparse-datetoday-to_date)
- [Runtime facts Node does not expose](docs/porting/runtime-facts.md#runtime-facts-node-does-not-expose)
- [A class and a method of one name are a callable class (`ChunkyPNG.Dimension`)](docs/porting/class-model.md#a-class-and-a-method-of-one-name-are-a-callable-class-chunkypngdimension)
- [RubyGems is not ported (`Gem::Deprecate`)](docs/porting/out-of-scope.md#rubygems-is-not-ported-gemdeprecate)
- [Core extensions are not installed on native prototypes (`config.active_support.bare`)](docs/porting/out-of-scope.md#core-extensions-are-not-installed-on-native-prototypes-configactive_supportbare)
- [A framework's load hooks have run by the end of boot (`ActiveSupport.on_load`)](packages/trailties/CLAUDE.md#a-frameworks-load-hooks-have-run-by-the-end-of-boot-activesupporton_load)
- [Ruby pattern matching has no port (`assert_pattern`, `deconstruct_keys`)](docs/porting/out-of-scope.md#ruby-pattern-matching-has-no-port-assert_pattern-deconstruct_keys)
- [A dispatch by name is spelled directly (`send`, `public_send`)](docs/porting/dispatch.md#a-dispatch-by-name-is-spelled-directly-send-public_send)
- [Ruby protocol methods with a different JS mechanism](docs/porting/dispatch.md#ruby-protocol-methods-with-a-different-js-mechanism)
- [A private generator may stand in for a block (`find_routes`, `match_route`)](docs/porting/dispatch.md#a-private-generator-may-stand-in-for-a-block-find_routes-match_route)
- [`inherited` is deferred to own-property memo guards (`ModelSchema.inherited`)](docs/porting/class-model.md#inherited-is-deferred-to-own-property-memo-guards-modelschemainherited)
- [`singleton_class` is a per-object subclass (`rbObjSingletonClass`)](docs/porting/class-model.md#singleton_class-is-a-per-object-subclass-rbobjsingletonclass)
- [A revived object copies a constructed instance (`init_with` / `marshal_load`'s `initialize`)](docs/porting/class-model.md#a-revived-object-copies-a-constructed-instance-init_with--marshal_loads-initialize)
- [importmap-rails and propshaft are out of scope; JavaScript is served by Vite (`vite_rails`)](docs/porting/out-of-scope.md#importmap-rails-and-propshaft-are-out-of-scope-javascript-is-served-by-vite-vite_rails)
- [dalli's wire layer is memjs](docs/porting/out-of-scope.md#dallis-wire-layer-is-memjs)
- [tzinfo's zoneinfo reader is not ported (`ZoneinfoDataSource`)](docs/porting/out-of-scope.md#tzinfos-zoneinfo-reader-is-not-ported-zoneinfodatasource)
- [Trails installs published versions only (`--edge`, `--main`, `--master`)](docs/porting/out-of-scope.md#trails-installs-published-versions-only---edge---main---master)
- [A boot-time file load is an awaited step (`nokogiri/extension`, mail's `unicode_tables`)](docs/porting/runtime-facts.md#a-boot-time-file-load-is-an-awaited-step-nokogiriextension-mails-unicode_tables)
- [racc's grammar compiler is not ported (`bin/racc`, `Racc::Grammar`)](packages/ruby-compat/CLAUDE.md#raccs-grammar-compiler-is-not-ported-binracc-raccgrammar)
- [A generated Ruby module is its directory (`wrap_in_modules`, `module_namespacing`)](packages/trailties/CLAUDE.md#a-generated-ruby-module-is-its-directory-wrap_in_modules-module_namespacing)
- [A non-isolated engine's generated class reads its parent through the loader (`ApplicationController` in a `--full` plugin)](packages/trailties/CLAUDE.md#a-non-isolated-engines-generated-class-reads-its-parent-through-the-loader-applicationcontroller-in-a---full-plugin)
- [Rails API-doc tooling is not ported (`Rails::API::Task`, `RDoc::Generator::API`)](packages/trailties/CLAUDE.md#rails-api-doc-tooling-is-not-ported-railsapitask-rdocgeneratorapi)
