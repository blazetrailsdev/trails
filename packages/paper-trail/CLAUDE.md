# paper-trail — Claude guide

Rules that bind only inside `packages/paper-trail`. The repo-wide rules, the
fidelity standard and the pre-PR checklist are in the root
[CLAUDE.md](../../CLAUDE.md). The design is RFC `0415-paper-trail-gem-port`.

## `request_store` is mapped, not ported (`RequestStore.store`)

`request_store` is a hash in `Thread.current`, with a Rack middleware and a
railtie that empty it when a request ends. paper_trail keeps one entry in it,
`:paper_trail`
(`vendor/paper-trail/v17.0.1/lib/paper_trail/request.rb:129-133`).

That entry is the `paper_trail` key of `IsolatedExecutionState`
(`packages/activesupport/lib/isolated-execution-state.ts`). `Request.store` is the
only function that reads it. Two rules follow:

- The server reuses its threads and does not clear that state, so
  `lib/frameworks/trails/trailtie.ts` deletes the key from
  `app.executor.toComplete`, in place of request_store's middleware and railtie.
- Two `PaperTrail.request({ … }, block)` blocks can overlap in one request, which
  threads cannot do in Ruby. `Request.with` runs its block inside
  `IsolatedExecutionState.fork("paper_trail", …)`, so each block has its own copy.

`lograge` is the precedent for the mapping and the cleanup
(`packages/lograge/CLAUDE.md`). Ruled by the operator on 2026-12-23. Do not add a
`request-store` package.

This section is the receipt for the missing `RequestStore.store` call:
`parity:api:calls` does not flag it, so a `@missingRailsCall` tag would be stale. The
`fork` call carries `@inventedArm fork — PERMANENT`.

## The application imports the trailtie (`require "paper_trail/frameworks/rails"`)

`paper_trail.rb:134-140` requires `frameworks/rails` when `Rails` is defined.
`@blazetrails/trailties` is an optional peer, so the root entry cannot import it
statically, and a top-level `await` is barred from a package's root import graph
(`scripts/test-deps/yaml-optional-dependency.test.ts`). The application imports
`@blazetrails/paper-trail/frameworks/trails.js` itself, as it does
`rack-attack`'s trailtie.

`paper-trail:install` adds that import (`addTrailsImport`), which the gem's generator
has no need to. A forgotten import fails silently: `whodunnit` carries over between
requests. Ruled by the operator on 2026-12-23.

## `--version-class-name` finds its template (`map_template_name`)

The gem's `map_template_name`
(`vendor/paper-trail/v17.0.1/lib/generators/paper_trail/migration_generator.rb`) has no
arm for `update_` names, so `update_item_subtype --version-class-name=X` looks for a
template that does not exist and writes nothing. The port adds the arm. Ruled by the
operator on 2026-12-23.

## A `":name"` in `meta` is a method, a `"name"` is a value

Ruby tells `meta: { a: :title }` and `meta: { a: "title" }` apart by type.
`Events::Base#modelMetadatum` reads the leading colon.
