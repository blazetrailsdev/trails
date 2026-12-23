# lograge — Claude guide

Rules that bind only inside `packages/lograge`. The repo-wide rules, the fidelity
standard and the pre-PR checklist are in the root [CLAUDE.md](../../CLAUDE.md).

## `request_store` is mapped, not ported (`RequestStore.store`)

`request_store` is a hash in `Thread.current`, with a Rack middleware and a
railtie that empty it when a request ends. lograge keeps two entries in it,
`:lograge_location` and `:lograge_unpermitted_params`
(`vendor/lograge/v0.16.0/lib/lograge/log_subscribers/action_controller.rb:10-17`,
`:58-72`).

Each entry is the key of the same name in `IsolatedExecutionState`
(`packages/activesupport/lib/isolated-execution-state.ts`). `parity:api:calls`
does not flag the four methods that call `RequestStore.store`, so they carry no
receipt and this section is it. The Node handler's pool reuses its threads and does not clear that state, so
`lib/trailtie.ts` deletes both keys from `app.executor.toComplete`, in place of
request_store's middleware and railtie. RFC `0415-paper-trail-gem-port` § Design 3
has the same mapping for paper_trail. Ruled by the operator on 2026-12-23. Do not
add a `request-store` package.
