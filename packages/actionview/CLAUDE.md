# actionview — Claude guide

Rules that bind inside `packages/actionview`. The repo-wide rules are in the
root [CLAUDE.md](../../CLAUDE.md).

## `RubyTracker` reads a template's compiled TypeScript (`DependencyTracker::RubyTracker`)

`RubyTracker` (`vendor/rails/v8.1.4.1/actionview/lib/action_view/dependency_tracker/ruby_tracker.rb`)
hands the handler's compiled source to `RenderParser::Default`, which is
`PrismRenderParser`
(`vendor/rails/v8.1.4.1/actionview/lib/action_view/render_parser/prism_render_parser.rb`).
`ActionView.renderTracker = "ruby"` registers it, and `load_defaults "8.1"`
sets that; `TSETracker` is the `"regex"` one. This replaces the ruling of
2026-10-18 that `TSETracker` answers `RubyTracker`'s three tests, which was made
when there was no `RubyTracker`.

trails' handler emits TypeScript, and no JS parser ships with actionview, so
`renderCallOptions` and `renderCallTemplate` read each call's text rather than
a Prism node: parentheses are unwrapped, one or two positional arguments are
`{ partial, locals }`, the `_tseBlock(...)` argument a block compiles to is not
an argument, as in Ruby, and the argument list is split at top-level commas
only. A `render` inside a string literal is not scanned, except inside a
backtick's `${}`. Comments and regex literals are skipped anywhere in the
source, but a `/` is told from a division by the character or keyword before
it, so it is misread after a closing `)` (`if (x) /'/.test(s)`, a regex read
as a division) and after a postfix `++`, `--` or `!` (`i++ / 2`, a division
read as a regex). A misread `/` can hide the `render` calls after it. A
backtick nested inside `${}` in a render call's arguments can also be misread.
These gaps are `prism-render-parser-walks-a-js-ast`.

## Templates are precompiled (`Template#compile`'s `module_eval`)

Rails compiles a template at its first render: `compiled_source`
(`vendor/rails/v8.1.4.1/actionview/lib/action_view/template.rb:449-493`) wraps
the handler's Ruby in a `def`, and `compile` (`:501-540`) hands it to
`mod.module_eval(compiled_source, identifier, offset)`. JS can only evaluate
source text through `eval`, `new Function` or `vm`, each of which runs code
that was never type-checked, and a `with` scope chain is sloppy-mode only, so
it cannot appear in an ES module. By operator ruling (2026-10-19,
2026-10-20), **file-backed `.tse` templates are precompiled in every
environment, and shipped code has no eval pipeline.** The split is:

- **`compileJs` is the Erubi step.** `@blazetrails/tse-compiler` turns TSE
  into JS, as Erubi turns ERB into Ruby.
- **The typed stand-in is `compiled_source`.** `virtualizeTse`
  (`packages/trails-tsc/lib/plugins/tse.ts`) writes the method body, its
  locals binding (Rails' `locals_code`) and its strict-locals signature as a
  TypeScript module, and `build-views` (`trails build`) writes one
  for every `.tse` file, partials and unused templates included, into
  `.trails/views/` (`--in-place` beside the file, for a package's own
  templates). It builds each stand-in with the options `Tse#call` would use
  (annotation, trim mode, trailing newlines, escape-ignore), and a file under
  any other registered handler gets a module wrapping that handler's `call`
  output, built at build time.
- **`tsc` is the compiler.** `build-views` emits `<template>.js` with a source
  map chained back to the `.tse` file, so a backtrace names the template's own
  line (Rails' `identifier, offset`). `Application#initialize` turns on
  Node's source-map support (`setSourceMapsSupport`, through the process
  adapter) before any template module loads.

The loader reads a template's module from where `build-views` writes it by
default: an identifier under `<root>/app/views/` loads
`<root>/.trails/views/<path>.js`, and any other identifier loads
`<identifier>.js`, which is where `--in-place` writes outside an `app/views`
root; inside one it writes `.trails/views/`, so no module sits where an
autoloader reads code. A build with a custom
`--out` (`BuildViewsOptions.outDir`) or a views directory not named
`app/views` and not built in place is for type-checking only, and rendering
from it raises `LoadError`.

`Template#compile` keeps its name and call site. It loads the emitted module
with an awaited `import()` under a URL no earlier load used (the `rbFLoad`
shape), names the method after `method_name`, and seats it on
`mod._compiledMethods`; Rails' `SyntaxError` rescue and non-keyword strict
locals check follow as written. A JS function has no keyword parameters, so
the seated method raises Ruby's `missing keyword` / `unknown keyword` /
`no keywords accepted` `ArgumentError`s itself before it calls the module's
default export. ESM never evicts a module record, so each
compile keeps its module for the life of the process where Rails' redefined
method is collected. That growth is bounded by the number of compiles: a
template compiles once per `Template` object, and only a cleared template
cache (a development reload) compiles it again. A file-backed template with no emitted module
raises `LoadError` ("cannot load such file -- <path>"), and a string-source
template (`Template::Inline`, `render inline:`, a `Template` built from a
string) raises `NotImplementedError` from the same loader in
`packages/actionview/lib/template.ts`. Test code compiles from source instead:
`packages/actionview/test/support/compile-template.ts` builds the same
stand-in, runs `transpileModule` and evaluates it, and the `other` vitest
project's setup installs it through `setTemplateCompiler`.

**`Template#spot` is line-based.** Rails' `spot`
(`vendor/rails/v8.1.4.1/actionview/lib/action_view/template.rb:231-246`) parses
`compiled_source` with Prism to find the failing node's span. trails builds no
second compiler, by operator ruling (2026-10-19), so no in-process JS parser
stands in for Prism: `spot` answers the backtrace line of `compiled_source`,
from the reported column to the end of that line, and carries
`@missingRailsCall parse — PERMANENT` against this section.

This is a genuine language shortcoming, ratified repo-wide here. Code that
serves it cites this section, and a new instance is not a new decision to
argue.

## An annotated template keeps its source-mapped line (`ERB#call`'s preamble)

Rails 8.1 annotates a template with
`@output_buffer.safe_append='<!-- BEGIN #{template.short_identifier}\n-->';`
(`vendor/rails/v8.1.4.1/actionview/lib/action_view/template/handlers/erb.rb:89`).
The literal newline adds a line `compile`'s `module_eval` offset does not
count, so an error on template line 1 is reported as line 2
(`vendor/rails/v8.1.4.1/actionview/test/actionpack/controller/render_test.rb:1533-1545`).
trails emits the same preamble, but one precompiled module serves both
annotation modes and its source map names the template's own line. By
operator ruling (2026-12-18), **an annotated template's error keeps its
source-mapped line**: line 1 stays line 1. Reproducing Rails' line would need
a compiled module per annotation mode and a loader that picks one.

## A template's bare names (`method_missing`, constant lookup)

A bare name in a template is read, in order, from the locals, the view (its
helpers, an app helper included), `TopLevel` (where the loader seats the
application's constants, and the frameworks theirs) and `globalThis`. So:

- `Date` is JavaScript's `Date`, as in every other TypeScript file: the lookup
  skips `TopLevel` for that one name. Ruby's is `TopLevel.Date`. In ERB `Date`
  is Ruby's.
- `Post.count()` and any other application constant need no import.
- `isPresent`, `isBlank` and `presence`, core extensions in Ruby, are methods
  of a module `helpers.ts` includes, so an app helper of the same name
  wins.

Ruled by the operator on 2026-12-28.

## A camelCase tag name is written in kebab-case (`TagBuilder#method_missing`)

Rails writes `tag.foo_bar` for `<foo-bar>`
(`vendor/rails/v8.1.4.1/actionview/lib/action_view/helpers/tag_helper.rb`). In
trails the method is camelCase, so `tag.fooBar` is `<foo-bar>`. The SVG
elements whose own name is camelCase, such as `linearGradient`, keep it. Ruled
by the operator on 2026-12-28.

## A partial's locals are camelCase (`local_variable`, `retrieve_variable`)

Rails names a partial's local after its file
(`vendor/rails/v8.1.4.1/actionview/lib/action_view/renderer/abstract_renderer.rb:43-52`,
`template.rb:207-211`) and adds `_counter` and `_iteration` for a collection
(`renderer/collection_renderer.rb:148-151`). In trails `_line-item` and
`_line_item` both give `lineItem`, `lineItemCounter` and `lineItemIteration`.
An `as:` name is kept as written. Ruled by the operator on 2027-01-01.

A record that reaches its partial another way gets the same name: Turbo's
`broadcastRenderingWithDefaults`, Action Text's `renderActionTextAttachment`
and `trixAttachmentContent`, and the TSE and jbuilder scaffold partials.
`build-views` and `DeriveLocalName` derive it for the types. None of them use
ActiveSupport's `camelize`: it reads the app's acronyms, which the types cannot
see, so `_user-jwt` is `userJwt` everywhere.

## A block outlives a synchronous helper (`<% times(2, () => { %>`)

A Ruby block has finished when the helper that yielded to it returns. In trails
a block that awaits something returns a promise, so:

- A helper that returns a promise owns its block's: it awaits the block, and may
  rescue its error.
- After a helper that returns at once, the template awaits every block still
  running, so no output is lost and an error reaches the render. The output is
  out of order: each block writes up to its first `await` before the next one
  starts, so `<% times(2, () => { %>a<%= later("L") %>b<% }) %>` writes
  `aaLbLb`. A helper that takes such a block has to be `async` and await it.
- When a helper throws after it has yielded, its error is the one raised, and an
  error from its block is dropped.
- A block that awaits nothing runs to its end inside the helper, in order. In a
  `<% %>` tag the helper gets the value the block returns, not a promise, and an
  error the block raises.

This holds wherever the call stands: in `<% const h = times(2, (i) => { %>`,
after `yes &&` or a braceless `if`, on a receiver (`view.times`), and in an
object argument (`f({ a: () => { %>`). The template awaits each such call, so
`h` is the helper's answer and not a promise of it. In a chain with `?.` before
the call, what follows the call is read with `?.` too, so a helper that itself
answers `null` gives `undefined` there and not a `TypeError`.

These blocks in a `<% %>` tag stay synchronous, and a promise written in one
renders as `[object Promise]`:

- the block of a method that reads its answer at once (`xs.some`, `map`,
  `filter`, `find`, `reduce`, `sort`, `replace`): awaiting would change the
  answer. In a `<%= %>` tag such a block may await: each block that does not
  still gives its answer, and one that does gives a promise of it.

A block inside a function that the template defines (`const g = () => {
times(1, () => { %>`, a method, accessor, class field or parameter default) may
await too. An `async` function awaits it in place. A synchronous one cannot: it
returns its own value at once, and the statement or output tag that ran it waits
for the block. So for a synchronous function:

- output that the function writes after such a block comes before what the block
  writes after its first `await`, and two calls in one statement (`const a = g(),
b = g()`) interleave as two blocks of one helper do;
- a promise written directly in the function's body, outside any block, renders
  as `[object Promise]`;
- the block's error is raised at the end of that statement. A `try` around the
  statement catches it; a `try` inside the function cannot;
- a helper that returns a promise keeps its block's error in that promise. When
  the function returns the promise, only a statement that is one call can handle
  it: `g().catch(done)`, `await Promise.allSettled([g()])`. A statement that
  keeps the value (`const p = g()`, `const q = await Promise.allSettled([g()])`)
  raises the error;
- when a helper throws after it has yielded, the block's output is still waited
  for, and its error is dropped.

What a condition or loop header starts (`if (g()) {`) is waited for before the
next output, at the end of the next statement or of the `try` block that holds
it, and whatever is left at the end of the render.

A scope waits only for the blocks it started, which it knows from the async
context (`getAsyncContext`).
A platform with neither `AsyncLocalStorage` nor `AsyncContext` cannot tell two
scopes apart while both are suspended: there one may wait for the other's block
and get its error. With `AsyncContext` alone, an `async` function that the
template defines has the scope of its caller, which may raise the error of a
block that the function would catch. All output still arrives before the render
ends.
