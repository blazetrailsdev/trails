# trails — Claude guide

The rules and conventions for working in this repo. For the Rails-port
methodology — working principles, the `@internal` JSDoc convention, and how to
measure progress — see [CONTRIBUTING.md](CONTRIBUTING.md). For project overview,
package list, and the `declare` / associations / enums / schema reference, see
[README.md](README.md). Rules that bind only inside one package live in that
package's `packages/<pkg>/CLAUDE.md`, and a citation of one names that file:
`packages/<pkg>/CLAUDE.md, "Section title"`.
The history behind each ratified decision — alternatives tried, measurements,
the PRs that settled it — is in
[docs/claude-md-decision-history.md](docs/claude-md-decision-history.md).

## Fidelity is the job

trails is a re-implementation of Rails, not a library inspired by it. When a
file has a Rails counterpart, write it as close to the Ruby as TypeScript
allows. The bar is **"would a Rails dev recognize this as the same method"** —
not "does it pass the tests."

Mirror, method by method and line by line:

- **Names.** Method, class, module, constant, and field names come from Rails,
  translated by the rules in
  [docs/ruby-ts-conventions.md](docs/ruby-ts-conventions.md) — that file is
  generated from `packages/parity/lib/conventions.ts` plus the `conventions`
  tables in the root and package `parity.config.ts` files, and is what `parity:api` actually
  matches on, so read it _before_ you pick a name, not after CI disagrees. It
  also covers file paths (`pathSegmentAliases` in `parity.config.ts`,
  `rubyFileTsOverrideGroups` in each `packages/<pkg>/parity.config.ts`). Every
  gate holds every package its own `parity.config.ts` does not `exempt`. If your name isn't the one that table produces
  from the Ruby name, you have a bug, not a preference.
- **Casing is translated, never mirrored.** trails uses Node casing
  everywhere: camelCase for code identifiers and option keys, kebab-case for
  names a user or file sees (generator namespaces, file and directory names,
  CLI tokens, locale and lookup keys). A Ruby value spelled snake_case
  (`scaffold_controller`, `test_unit:model`) is `scaffold-controller`,
  `test-unit:model`. A difference that is only snake_case against kebab-case or
  camelCase is not a deviation: it is not receipted, not baselined and never
  filed as a story, and a story proposing snake_case "like Rails" closes
  `FALSIFIED:`.
- **Locals and parameters.** A local or parameter keeps the Rails identifier,
  camelCased — Ruby `stmt` is `stmt`, not `statement`; `klass` is `klass`, not
  `modelClass`. Same for parameter _order_ and defaults.
- **Control flow.** Same branches, in the same order, with the same guards and
  early returns. Do not collapse two Rails branches into one, invert a guard,
  reorder side-effect-free calls, or drop a check you believe is unreachable.
- **Decomposition.** If Rails extracts a private helper, extract it, with the
  Rails name. If Rails inlines something, inline it. One Rails method is one TS
  method.
- **No extra abstraction.** Do not add a helper, wrapper, indirection layer, or
  "cleaner" rewrite that Rails does not have. Extra surface is measured —
  `pnpm parity:api:extra` reports every public TS name with no Ruby counterpart.
  If you genuinely need one, declare it with a `@noRailsEquivalent` JSDoc tag;
  that tag is the only sanctioned exception. A receipt has exactly two shapes
  and carries no prose: `PERMANENT`, where the token is the whole receipt, and
  `CONVERGEABLE <story-id>`, where the story IS the receipt and the tag only
  points at it.
- **Errors.** Same error class, same message string, same raise site.
- **Speed.** A declaration or arm that exists only for a measured hot path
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

**Only a genuine TypeScript language shortcoming can justify a deviation** —
and even then, converge the shape as far as the language allows and keep the
Rails name. There is almost always a way around:

- Ruby `x=` that must be async → keep the Rails name in a `setX()` method
  rather than renaming the concept (a TS `set` accessor can't be awaited).
- Ruby `include SomeModule` → `include()` / `Included<>` from
  `@blazetrails/activesupport`, or `this`-typed functions assigned to the class
  (see docs/porting/modules.md § "Module mixins"), so the code still lives in the Rails file at the
  Rails name.
- Ruby `obj.clone` / `obj.dup` → `rbObjClone(obj)` / `rbObjDup(obj)` from
  `@blazetrails/ruby-compat` (MRI `rb_obj_clone` / `rb_obj_dup`): they copy
  the ivars and dispatch the class's `initializeClone` / `initializeDup` (else
  `initializeCopy`), ported at their Rails names. Never open-code the
  `Object.create` + copy at a call site.
- Ruby kwargs, blocks, and `method_missing` each have a settled trails idiom.
  Find it and use it; don't invent a new shape.

"TypeScript can't do this" is a claim you have to actually try to disprove
first. Deviation from Rails is almost always wrong; matching Rails is almost
always right. Every deviation you do ship is justified **at the call site**,
not in the PR body.

### A documented deviation is debt, not permission

Convergence is the goal. Every deviation register in this repo — the
`call-mismatches-exclude` baselines, `@noRailsEquivalent`,
`@missingRailsCall`, `SKIP_GROUPS`, the bump ledger
(`vendor/<source>/bump-ledger/pairs/<package>.json`, RFC 0191), and every deviation story in a
package RFC or a `<package>-surfaced-deviations` bucket — is a **burndown ledger**, not a settled
decision. A row in one of them says "we know this is wrong and haven't fixed it
yet." It is never a licence to leave it, to copy the pattern into new code, or
to add a sibling row next to it.
Which registers are JSDoc tags at a declaration and which stay JSON is in
[docs/infrastructure/curation-register-split.md](docs/infrastructure/curation-register-split.md).

So:

- **Finding an existing deviation next to your work is a reason to converge it,
  not to match it.** If it's out of scope for your PR, file it
  (`tasks new <rfc> <slug> --body-file <path>`) with the Rails `file:line`
  you already have in front of you. Do not silently propagate the shape.
- **A deviation-convergence story always converges.** Do not close one by
  writing a better justification for the deviation, by broadening a baseline
  reason, or by moving it to a different register. `tasks block` is for a
  story waiting on something that can change: another story, an unported
  package, an upstream release, an operator decision. Name that thing, and prefer
  a `deps` edge when it is a story. A story that can never converge is not
  blocked: once the limit is ratified in this file or ruled on by the operator, `tasks close` it with a reason that starts `PERMANENT:` and
  stands alone, after its receipts in the code are `PERMANENT` too. A story
  whose premise or acceptance criteria turned out wrong closes with
  `FALSIFIED:`. Both are rare, and "it would be a bigger diff" is neither.
- **Never widen an allowlist to cover new work.** Baselines are only-shrink by
  construction; adding a row for code you are writing right now inverts the
  entire mechanism.
- **Only a genuine TypeScript language shortcoming is ratifiable**, and only
  after you have tried the settled workaround above. "Cleaner in TS", "more
  idiomatic", "the tests pass either way", and "this is how the rest of the file
  does it" are not language shortcomings.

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
- **A Ruby Symbol is a JS string, never a JS `Symbol`.** `:short` is `"short"`.
  JS `Symbol` / `Symbol.for` is reserved for private keys and brands — using it
  to model a Ruby Symbol value puts a type in the port that Rails devs don't
  read as a Symbol and that no other package uses. Where a method's control
  flow turns on `Symbol === x` (a Symbol meaning "look this up" against a
  String meaning "use this literally" — `I18n::Backend::Base#localize`'s
  `format`, a `:default` that names another key), keep the Symbol's leading
  colon in the string: `":short"`, and `.slice(1)` for its name. The colon is
  the discriminator Ruby gets from the type, and it is how the value already
  renders through `inspect`.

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

## Working in this repo

- Do use worktrees for any changes; leave the default worktree for the user.
  Always use `scripts/start-worktree.sh` to start a worktree.
- **The Rails source of truth is vendored at `vendor/rails/`** (populated in
  every worktree by `start-worktree.sh`; refresh with `pnpm vendor:fetch` from
  the main worktree; bumping a `ref` follows the procedure in
  [vendor/README.md § "Upgrading a source"](vendor/README.md#upgrading-a-source-bumping-ref)).
  Before porting or fixing anything, read the corresponding Rails code and test
  there — e.g. `vendor/rails/v8.1.4.1/activerecord/lib/active_record/...` and
  `vendor/rails/v8.1.4.1/activerecord/test/cases/...`. The canonical test schema is
  `vendor/rails/v8.1.4.1/activerecord/test/schema/schema.rb`, which
  `packages/activerecord/test/support/test-schema.ts` mirrors — when a
  test needs a table or column, check schema.rb first; if it's not there,
  don't invent it. Likewise, Rails' test models live in
  `vendor/rails/v8.1.4.1/activerecord/test/models/` (ours:
  `packages/activerecord/test/models/`) and its fixture data in
  `vendor/rails/v8.1.4.1/activerecord/test/fixtures/` (ours:
  `packages/activerecord/test/fixtures/`) — mirror those too
  rather than making up models or fixture rows.
- To map a trails test name or method/constant to its vendored Rails
  `file:line` instead of hand-grepping, run `pnpm rails:find <query>` — it
  reuses the test-compare / api-compare manifests and falls back to a scoped
  grep of `vendor/rails/v8.1.4.1/activerecord/`, tagging each result with the mode.
- A `vendor/<source>/…` citation names the version it was verified against
  (`vendor/rails/v8.1.4.1/…`, not `vendor/rails/…`); `pnpm vendor:recite`
  rewrites unversioned or stale citations to each source's active version, and
  `packages/parity/test/vendor-citations.test.ts` (Preflight, so docs-only PRs too) fails
  CI on any citation it would rewrite
  (`ruby-compat-needs-mri-citation` additionally resolves each
  `vendor/ruby/<version>/<file>:<line>` against the tree).
- Two reference tables answer "what do I call this?" without guessing, and both
  are CI-verified current:
  **[docs/ruby-ts-conventions.md](docs/ruby-ts-conventions.md)** for the
  Ruby→TS name and file-path translations `parity:api` matches on (generated
  from `packages/parity/lib/conventions.ts` and the tables in
  `parity/conventions.ts` — change the rule there, never hand-edit the doc),
  and `SKIP_GROUPS` / `SCOPED_SKIP_GROUPS` in `parity/conventions.ts` (the
  config's `conventions`) for the members deliberately not mirrored, each with
  its reason.
  If you think a Ruby name has no reasonable TS spelling, check `SKIP_GROUPS`
  before inventing one.
- Do NOT use subagents unless explicitly requested.
- **Write no prose comments.** `blazetrails/no-freeform-comments`
  (`packages/parity/eslint/no-freeform-comments.mjs`) deletes every comment
  except: a JSDoc tag in `KEPT_TAG_NAMES` (`@internal`, `@noRailsEquivalent`,
  `@missingRailsCall`, `@missingRailsArgs`, `@missingRailsName`,
  `@inventedArm`, `@inlinedFrom`, `@perf`, `@empty`, `@deprecated`,
  `@nativeForm`), with its receipt; a directive `DIRECTIVE_RE` matches
  (`eslint-*`, `globals`, `exported`, `@ts-expect-error` / `@ts-ignore` /
  `@ts-nocheck`, `prettier-ignore`, a v8 / c8 / istanbul / node:coverage
  ignore, `@vitest-environment`, `#!`, `boundary:`, `@boundary-file:`,
  `@nie disposition=`, `drift-ok:`, `PERMANENT-SKIP:`, `BLOCKED:`); and a
  `vendor/ruby/<file>:<line>` citation. Rails' own comments and `.rb:LINE`
  citations go too. The rule does not run on the trees `eslint.config.mjs`
  excludes (`scripts/`, `eslint/`, `packages/parity/`, `packages/website/`,
  `examples/`, the root configs), except on the files it lists in
  `sweptFilesInsideUnsweptTrees`; elsewhere in those trees a comment is kept only for context the
  code cannot show (a hidden bug, a broader invariant), never to narrate a line.
- **Run a workspace tool with `pnpm exec <tool>`** (or its `pnpm <script>`),
  never `npx`: outside the workspace `npx` silently installs the registry's
  latest version. `.claude/hooks/no-npx.py` refuses it.
- **Node and pnpm come from `.tool-versions`.** `.claude/hooks/session-env.sh`
  exports the asdf shim dir and `ASDF_<TOOL>_VERSION` for every Bash call, so
  a command run from the scratchpad or `/tmp` gets the pinned versions. The
  variables outrank every `.tool-versions`, so a command run in another repo
  (the tasks checkout pins its own node) gets trails' pins too; run it as
  `env -u ASDF_NODEJS_VERSION -u ASDF_PNPM_VERSION <command>` to use that
  repo's own. Never put an `~/.asdf/installs/...` path on `PATH`.
- **AR work tracking lives in the `tasks` repo, not in docs.** Pick work via
  `tasks` (`ready` / `next-bundle` / `claim`) — never by hand-editing an
  `activerecord` plan doc, and never by hand-editing a story's `status:` or
  `pr:` (see "Task state vs. task prose" below — that edit does nothing and
  fails CI).
- **The `tasks` CLI itself lives in the tasks repo** (`src/cli.ts`, entered
  through its `bin/tasks`). trails' `pnpm tasks` is a shim,
  `scripts/tasks/tasks.sh`, that finds a tasks checkout and hands off; the CLI
  resolves the working tree it acts on from your cwd — your worktree's own
  `tasks/` symlink — and `tasks where` prints what it resolved. `tasks` is also
  on the `PATH` (installed by `start-worktree.sh`) and works from any cwd; call
  it bare, which skips pnpm's start-up, and this file does. Fix
  CLI bugs in the tasks repo, not here.
- Do NOT add "Co-Authored-By" lines to commits or "Generated with Claude
  Code" lines to PR descriptions.
- After opening a PR, run the `/link` skill with the PR number so webhook
  notifications (reviews, CI failures) are delivered to this pane. Reviews
  land at `~/.btwhooks/data/github/blazetrailsdev/trails/$PR`.
- **Do NOT poll for CI results.** Once `/link` is run, CI outcomes arrive
  automatically via the webhook when the run finishes — no `gh pr checks`
  watch loops, no repeated `gh run` polling, no sleeping-and-rechecking
  (it just wastes turns). The webhook reports failures only: if the run fails
  a notification lands here, so no notification means CI passed. Move on after
  linking — don't wait around watching for a result.
- **Push once per review round, not after every commit.** Every push starts a
  full CI run and cancels the one before it, so a string of small pushes burns
  runners on runs that never finish. Commit locally as often as you like, run
  the local checks in § "Before you open the PR", and push once when the
  round's work is done: the initial PR, then one push per batch of review
  feedback or CI-failure fixes. A draft PR runs light CI only (Preflight,
  build/typecheck, lint and the cheap checks) and reports `CI (draft)`, not
  `CI`: a green draft has not run the sharded test suites, which start when it
  is marked ready for review, as do Playground and the website preview. The
  SQLite and PG lanes wait for ready too, unless the diff touches adapter
  paths or the PR carries `run-db-adapters`; MariaDB runs on a PR only then,
  and otherwise on the nightly.
  The `run-full-ci` label runs the suites and adapter lanes on a draft. It is
  only for a PR that changes the CI workflow itself (`.github/workflows/ci.yml`,
  `.github/actions/`, `scripts/ci/plan.mjs`), where the full run is what is
  being tested. Never add it to any other PR: mark the PR ready for review instead.
- **The compiler is TypeScript 7.1** (the exact `7.1.1-rc` release candidate,
  root `package.json`). `pnpm build` / `pnpm typecheck` compile the workspace cold
  in ~10s, and the bare `typescript` import is only a version string: package
  code reaches the compiler through `typescript/*`. The classic 5.x
  API survives only as the `typescript-5` alias (5.9.3), for `scripts/`
  (import it by that name, never as bare `typescript`) and `trails-tsc`. The
  lint/typedoc toolchain runs on TypeScript 6.0, whose `esnext.temporal` lib
  5.9 lacks; `.pnpmfile.cjs` moves its peers, and a lint rule that reads the
  checker imports the `typescript-6` alias (RFC 0125).
- **Do NOT run the whole test suite locally** (`pnpm test`, `pnpm -r test`,
  `pnpm --filter activerecord test`, etc.). CI runs the full suite on every non-draft
  push. Locally, run only the individual test files or small groups you
  touched: `pnpm vitest run path/to/file.test.ts` or
  `pnpm vitest run -t "specific test name"`. The full AR suite forks 6
  workers per invocation; multiple parallel agents running it concurrently
  saturate the host (load avg 100+).

### Task state vs. task prose

The tasks repo is a **SQLite database plus markdown**, not git-as-database. A
story's _prose and structure_ live in the `.md` file and change by PR; a story's
_state_ lives in the DB and changes only through a `tasks` verb. Every
frontmatter field has exactly one authority, and the two sets are disjoint —
which is why `tasks ingest` (git → DB) and `tasks export` (DB → git) can both
run without ever fighting over a field.

| Owner        | Fields                                                                                    | Changed by                     |
| ------------ | ----------------------------------------------------------------------------------------- | ------------------------------ |
| **Markdown** | `title`, `rfc`, `cluster`, `deps`, `deps-rfc`, `est-loc`, `packages`, body prose          | edit the file, open a PR       |
| **Database** | `status`, `pr`, `claim`, `assignee`, `blocked-by`, `closed-reason`, `priority`, `updated` | a `tasks` verb — never by hand |

The authoritative list is `DB_OWNED` in the tasks repo's `src/ingest.ts`; when
this table and that constant disagree, the constant wins. Two rules of thumb
cover every field, including ones this table forgets:

- **Rewriting what the work IS** — retitling, resizing `est-loc`, adding a
  dependency, rewriting acceptance criteria — is a markdown edit. Edit the file,
  commit, open a PR; ingest picks it up when the PR merges. The one exception
  is dependency wiring: `tasks set-deps <id> <csv>` (or `--add a,b` /
  `--remove a,b`; `tasks set-deps-rfc` for `deps-rfc`) rewrites the file on
  main, refuses a dangling reference or a cycle, commits, pushes and ingests —
  use it instead of hand-editing `deps:` and asking to push to main.
- **Recording what HAPPENED to the work** — claimed, in progress, done, blocked,
  closed, reprioritized — is a verb: `tasks claim <id>` (`--assignee <name>` for
  `assignee`), `tasks in-progress <id> --pr trails#N`,
  `tasks done <id> --pr trails#N` (the PR is `repo#N` — `tasks#94`,
  `trailmap#22` for other repos; a bare number is refused),
  `tasks block <id> <reason>`, `tasks close <id> <reason>`,
  `tasks priority <id> <n>`, `tasks status-set <id> <status>` for anything
  else. `updated` is stamped by whichever verb you ran.

**Hand-editing a DB-owned field is the one failure worth spelling out**, because
it is silent rather than loud: ingest skips DB-owned columns by design, so
`status: done` typed into a story file reads correctly to a human, merges
cleanly, and marks nothing done. The tasks repo's CI runs an owned-fields guard
that turns that into a red naming the verb to use instead — but the rule is the
point, not the guard, and the guard only judges stories your PR _modified_.

Two traps follow from the DB being a real, _shared_ database:

- **`tasks ingest` is a sync verb, not an inspection verb.** It publishes
  main's markdown into the shared DB. Do not reach for it to check that a
  branch's stories parse — that is `tasks show` / `tasks list` /
  `pnpm validate` in the tasks worktree.
- **A worktree's `.git` is a pointer file into the main checkout**, so the
  `.git/tasks.db` your worktree resolves IS the shared database — every other
  agent reads and writes the same rows, and the read verbs answer from it, not
  from your branch's markdown. Gitignored does not mean local.

**Creating a story is authoring, so it is markdown**: `tasks new <rfc>
<slug> --body-file <path>` writes the file, commits it, and ingests it to create
the row. Do not insert a row any other way. The `status:` in a _brand-new_ file
is honored as a birth seed on insert only and ignored by every later ingest — a
seed value, not a sync value, which is why the CI guard judges modified stories
and not added ones.

## Conventions

- [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).
- Tests live in `packages/<pkg>/test/`, laid out as the upstream gem's `test/`
  tree.
- Prefer small, focused modules.
- **PR size ceiling: the LOC number stated in your task prompt's "Hard rules"
  block** — that block is the single source of truth (btwhooks fills it from
  `PR_MAX_LOC`, so the number can be retuned without editing this file). Working
  without such a prompt? Keep the PR small and ask before opening a big one.
  Counted as additions + deletions, excluding lockfiles, snapshots, and
  generated parity fixtures; docs-only changes — `.md` files, READMEs, RFC/story
  prose — are exempt. Check before opening with
  `git diff --shortstat origin/main...HEAD -- ':!**/pnpm-lock.yaml' ':!**/__snapshots__/**' ':!**/*.md'`
  (`.md` files are excluded because docs-only changes are exempt; subtract them
  manually if your PR mixes code and docs).
  Tests and fixtures count. **Do NOT fan out into sibling PRs yourself.** Keep
  each PR scoped to the single story you claimed; ship the portion that fits
  and register the rest as new stories. If the work is larger than one PR, or
  you discover additional work that belongs in a separate PR, do NOT open it
  yourself — add a new story to the epic with
  `tasks new <rfc-slug> <story-slug> --body-file <path>` so it gets
  scheduled and owned separately. **Capture the context you have right now:**
  `tasks new` refuses an empty/skeleton-only body, so pass `--body-file` with
  the `## Context` (the trails/Rails `file:line` you just read) and
  `## Acceptance criteria` — a title-only stub forces an expensive re-derivation
  later. The only exception is a single mechanical rename — note it in the PR
  body.
- **Do NOT stack PRs.** Each PR branches from `main` and stands alone. Stacked
  branches re-run CI on every parent rebase, force the reviewer to re-review
  the same diff, and conflict with sibling agents working in parallel. If a
  feature needs splitting, open each split PR from `main` with
  **non-overlapping files**; if true ordering is required, ship the first PR,
  wait for merge, then open the next from updated `main`.
- Open new PRs in **draft** status.
- Do NOT reply to PR comments — replies are invisible to reviewers. Address
  feedback via code changes or PR description edits instead, or discuss with
  the user in conversation.
- Do NOT add empty stubs or placeholder interfaces. If a feature isn't
  implemented yet, don't create an empty file for it.
- **NEVER rename or reword test names.** Test names are how `parity:test`
  matches our tests to Rails tests. If a test fails or the behavior doesn't
  match the name, fix the implementation — not the name. Read the
  corresponding Rails test first. The one thing that does change is the token
  renames in [docs/ruby-ts-conventions.md](docs/ruby-ts-conventions.md), which
  apply to test names too — trails spells `tse`, never `erb`, everywhere,
  including inside a `describe`/`it` string. Rails'
  `test "ERB::Util.html_escape should escape unsafe characters"` is
  `it("TSE::Util.html_escape should escape unsafe characters")`; `parity:test`
  normalizes both sides, so the renamed name still credits. `ERB` survives only
  where the text quotes the Ruby side (a `Mirrors:` JSDoc line, a Rails path).
  `rails` is `trails` the same way: `test "rails env is dev"` is
  `it("trails env is dev")`, unless the test is about real Rails interop.
- **Canonical tables only — no bespoke tables.** In AR tests, get the canonical
  schema + fixtures through `fixtures({ ... })` (the endgame surface: one call
  wires the handler, transactional fixtures, and the canonical schema); never
  re-declare a table inline or invent a free table name. For lower-level setup,
  the canonical loader (`loadCanonicalSchema` in `support/canonical-schema.ts`)
  lays the schema directly. Use the official
  models in `packages/activerecord/test/models/`. Table, column, and
  model names must match Rails exactly. If a test needs something the canonical
  schema lacks, add it to the canonical schema — do not reach for a bespoke
  schema. (`defineSchema` is the retired trails invention being removed by RFC
  0059; don't reach for it in new tests.)

## Before you open the PR

Run these in order. Each gate's full contract — mark regimes, tighten
commands, receipt shapes, enrollment sets — is in
[docs/parity-gates.md](docs/parity-gates.md); read the relevant step there
before you baseline, tighten or receipt anything. Write only `parity:*` script
names: the old `api:*` / `test:compare` / `test:assertions:*` aliases are
deprecated and never go in a doc, comment, script or CI step.

Every ratchet gate below (`parity:api:calls`, `:calls:args`, `:params`,
`:predicates`, `:extra:gate`) shares one contract: it is **only-shrink**, the
fix is the code and never the mark, a converged row is deleted by hand and its
mark narrowed with the gate's `:tighten` command, and there is **no reseed**
(`--write` buries the one row you meant to retire). `:params` and
`:predicates` keep marks with no rows; the lint rules in steps 5–6 have
neither. A receipt is `PERMANENT` or `CONVERGEABLE <story-id>`; a tag claiming
neither is an error.

1. **Size.** `git diff --shortstat origin/main...HEAD -- ':!**/pnpm-lock.yaml' ':!**/__snapshots__/**' ':!**/*.md'`
   against the LOC ceiling in your prompt's "Hard rules" block.
2. **Touched a ported method body?** `pnpm parity:api:calls` (call set, RFC
   0047; `API_COMPARE_FORCE=1 pnpm parity:api --calls` past a warm cache) and
   `pnpm parity:api:calls:args` (call arguments, RFC 0095). A new mismatch is
   fixed by calling what Rails calls, with what Rails passes; a baseline row
   is the fallback and costs a reviewed one-line `reason` for the row **you**
   add. The debt metric is the row count (RFC 0084). One justified omission
   can carry `@missingRailsCall` / `@missingRailsArgs` at the call site.
   `naming` rows are never baselined in the AR require-closure or
   `NAMING_ENROLLED_PACKAGES`: rename, or receipt with `@missingRailsName`. An
   arm or call your body ADDS is invisible to both gates: converge it, or
   receipt it with `@inventedArm <token>` (`pnpm parity:api:arms:throws`). A
   constructor with `@inlinedFrom` tags: `pnpm parity:api:inlined` (and
   `:fix`).
3. **Touched a signature?** `pnpm parity:api:params` (RFC 0126): a parameter
   keeps the Rails identifier, camelCased. **Ported a Ruby predicate?**
   `pnpm parity:api:predicates` (RFC 0156): `foo?` is `isFoo` (or a
   boolean-typed member), never a value-typed `foo`.
   **Added or renamed a `?` or `_` name?** Follow docs/porting/naming-shape.md § "A `?` or `_` in a
   name"; its gate is `pnpm parity:api:naming-shape` (`--list <pkg>` for
   the rows).
4. **Added a public TS name?** `pnpm parity:api:extra --package <pkg>` lists
   names with no Ruby counterpart: delete it, fold it into the ported method,
   or receipt it with `@noRailsEquivalent`. Never defer it to an allowlist.
   `pnpm parity:api:extra:gate` (RFC 0117) gates `novel` and `total`; a pinned
   or rowless package needs a receipt or a deletion, and no package is ever
   un-pinned to turn a run green.
5. **Wrote an `@internal` tag?** `blazetrails/rails-private-jsdoc` requires it
   where Rails is private on every host; `unbacked-internal-needs-receipt`
   (RFC 0121) requires a `@noRailsEquivalent` receipt on one Rails does not
   back. Both enrollment sets are only-grow.
6. **Working in `arel` or `activemodel`?** `pnpm lint --fix` after step 2:
   `rails-file-structure-method-order` needs the manifest `pnpm parity:api`
   builds, and silently passes without it.
7. **Changed the declared type of an exported member?** (a narrowed return
   type, a removed union arm, a newly typed parameter) Run full-tree
   `pnpm lint --fix` and commit the casts it removes. The per-PR Lint job
   lints only changed files, so it cannot see the
   `@typescript-eslint/no-unnecessary-type-assertion` reports your change
   raises elsewhere: trails#8307 made 106 casts redundant and left `main`
   red until trails#8316.
   Then run `pnpm examples:typecheck`, which type checks the example apps, the
   guides and the playground as CI does (~2 minutes after a build).
8. **`pnpm parity:api` / `pnpm parity:test`** deltas must be non-negative.
9. **Touched a unit in a bump ledger?** A pair or test with a row in
   `vendor/<source>/bump-ledger/pairs/<package>.json` (or `<source>.tests.json`) is
   not yet re-verified against the new upstream tree. Re-read the port
   against the new body, converge it, and run
   `pnpm tsx packages/parity/lib/api-compare/body-pins.ts --pin <ruby-file>`, which deletes
   its row; from then every ratchet applies to it at full strength. Never add
   a row, and never re-pin a body you did not re-read
   ([vendor/README.md § "Upgrading a source"](vendor/README.md#upgrading-a-source-bumping-ref)).
10. **`pnpm parity:changed`** is the one-command local check: it runs CI's
    comparison gate stack scoped to each changed package (~20–30s each, a
    quarter of the cores' worth at once; `--jobs=<n>` sets it). When
    `ruby-compat` or `activesupport` changed, `--full` adds the unscoped
    `pnpm parity:api` compare; it does not run the gate stack unscoped.
    The receipt audit and the naming-shape gate run with it. The pre-push hook
    stops a push that changes a compared package's `lib` or `test` until this has
    passed every unit of that package on that content, and a push whose tree
    fails `pnpm typecheck`. A rerun skips a unit whose recorded pass still holds;
    `--force` reruns every unit.
11. **Added a package, a test file, a script or a CI job?** `pnpm guards` runs
    every test that holds a hand-kept list to the tree (~1–2 minutes), so every
    list that needs a row shows at once
    ([docs/parity-gates.md](docs/parity-gates.md#hand-kept-lists-pnpm-guards)).

The pre-commit hook regenerates and stages what a commit's inputs feed: the
constant tables and `constant-residue.json`, `docs/ruby-ts-conventions.md`, and
`papers.lock.json` / `LICENSES.md`. A generator that fails stops the commit and
names its command.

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
- [Method visibility is compile-time only (`Module#private`, `basic_obj_respond_to`'s `pub`)](docs/porting/visibility.md#method-visibility-is-compile-time-only-moduleprivate-basic_obj_respond_tos-pub)
- [Ruby Strings are JS string primitives (no mutable String carrier)](docs/porting/strings.md#ruby-strings-are-js-string-primitives-no-mutable-string-carrier)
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
- [A boot-time file load is an awaited step (`nokogiri/extension`, mail's `unicode_tables`)](docs/porting/runtime-facts.md#a-boot-time-file-load-is-an-awaited-step-nokogiriextension-mails-unicode_tables)
- [racc's grammar compiler is not ported (`bin/racc`, `Racc::Grammar`)](packages/ruby-compat/CLAUDE.md#raccs-grammar-compiler-is-not-ported-binracc-raccgrammar)
- [Rails API-doc tooling is not ported (`Rails::API::Task`, `RDoc::Generator::API`)](packages/trailties/CLAUDE.md#rails-api-doc-tooling-is-not-ported-railsapitask-rdocgeneratorapi)
