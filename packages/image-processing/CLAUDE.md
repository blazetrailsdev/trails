# image-processing — Claude guide

Rules that bind only inside `packages/image-processing`. The repo-wide rules
are in the root [CLAUDE.md](../../CLAUDE.md); docs/porting/runtime-facts.md
§ "Runtime facts Node does not expose" keeps a pointer to the section below.

## A wasm-vips `Image` is freed by `delete()` only

ruby-vips registers
libvips' tracked memory with Ruby's GC, so an unreferenced `Vips::Image` is
collected under memory pressure
(`vendor/image_processing/v1.14.0/lib/image_processing/processor.rb:11-35`).
wasm-vips 0.0.20 binds `Image` by raw pointer, and its embind glue registers
a handle with its `FinalizationRegistry` only when the handle holds a smart
pointer, so no `Image` is ever finalized; V8 cannot see the wasm heap either,
so a decode would not prompt a collection. Measured on trails#9710: each
4032×2688 transform kept ~34 MB until "vips_tracked: out of memory".
`Processor.call` and every `ImageProcessing::Vips` operation that supersedes
an intermediate it created deletes that intermediate, carrying
`@inventedArm delete — PERMANENT` (`deleteAccumulator` in `processor.ts`).
A handle the caller passed in is never deleted. Ruled by the operator on
2026-11-04.

## A loader wasm-vips lacks is skipped at run time (`assert_loader_blocked`)

wasm-vips ships no openslide, FITS, MAT, NIfTI or dcraw loader. The five
Campfire tests that assert those are blocked
(`vendor/campfire/v1.5.13/test/lib/vips_loader_policy_test.rb`) keep
upstream's own run-time skip, "libvips does not support … on this system", in
`examples/chat/test/lib/vips-loader-policy.test.ts`. They are not parked as
`it.skip`, so they run if wasm-vips gains the loader. Ruled by the operator on
2026-12-13.

## `method_missing` definers in this package

Class-specific rules under docs/porting/dispatch.md § "Ruby protocol methods with a different JS
mechanism"; its cross-table rules and
[docs/method-missing-definers.md](../../docs/method-missing-definers.md) apply too.

- `image_processing/chainable.rb`'s Proxy answers `then` with `call()`, so
  `await builder` runs the pipeline. JS awaits anything with a `then`:
  returning a builder from an `async` function, or resolving a promise with
  one, runs it too, and with no source that raises "source file is not
  provided" (`pipeline.rb:11`). `catch`, `finally`, `constructor`, `toJSON`
  and every symbol are never queued.
