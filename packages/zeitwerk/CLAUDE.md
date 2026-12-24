# zeitwerk — Claude guide

Rules that bind only inside `packages/zeitwerk`. The repo-wide rules, the
fidelity standard and the pre-PR checklist are in the root
[CLAUDE.md](../../CLAUDE.md), which also keeps every heading below as a
pointer so code citations of the form `CLAUDE.md, "Section title"` resolve.
A `§ "…"` reference below names a section of the root file unless it names
one in this file.

## `Module#autoload` is a build step (`Zeitwerk::Loader#define_autoload`)

`define_autoload` calls `Module#autoload`
(`vendor/zeitwerk/v2.8.1/lib/zeitwerk/loader.rb:597`), which binds a name and
runs `require` synchronously at first reference. JS has no hook on an unresolved
identifier and no synchronous `import()`. **The asynchrony goes at the load, and
the walk's result can be built ahead of time.** In development and test the walk
runs in process at `setup`. `trails build` (`buildAutoload`)
boots the application through `setup_main_autoloader`, with each loader's
`setup` and `eager_load` stubbed so no application file is imported, runs the
same walk, and writes `manifest.json`, `imports.generated.js` and `constants.generated.d.ts` to
`.trails/autoload/<tag>/` for each loader, with paths relative to
`Loader#manifestRoot`, the application root. For an application it also writes
`.trails/autoload/install.generated.js`, which imports `config/application`
and assigns each of `Trails.autoloaders`' `imports` from its tag's map, and
`.trails/entry.generated.js`, which imports that and re-exports
`config/environment`. An ahead-of-time compiler starts from the entry: every
`require` then reaches its file through a literal `import()` it can see, where
`importer`'s `import(url)` is opaque to it. The install module imports
`config/application` itself rather than relying on the entry's import order,
because `config/application` awaits at top level and a sibling import that does
not depend on it runs before it finishes. Every path names the file the walk
found: Node runs a `.ts` file as it stands, and a bundler resolves it.
A namespace defined by an nsfile (`Loader#nsfile`) has that file as its row's path, under the
cname its directory gives. The digest leaves the tag out, so an untagged loader's manifest still matches
when it is named by path. A namespace's load is what reveals the constants below it in
Ruby, so the step seats an empty module for each namespace and descends.
`Loader#manifest`, a parsed manifest or a path to one, makes `setup` fill
`autoloads`, `namespace_dirs` and `shadowed_files` from its rows, and a digest that differs from
the running configuration raises. With a manifest set up, `ls`, `dir?` and
`File.exist?` answer from its rows, so the eager load variants, `load_file`,
`cpath_expected_at` and `all_expected_cpaths` read no directory; a path the walk
left out (hidden, not code) is unknown there, so
`load_file` and `cpath_expected_at` raise "does not exist" for it and
`eager_load_dir` raises "is not a directory". An ignored path the walk expanded
is recorded, so those answer as Ruby does for it. A reload walks the file
system, as `setup` does, so it sees what changed since the build. New names
the step needs carry `@noRailsEquivalent PERMANENT` against this section. This is a genuine language
shortcoming, ratified repo-wide by RFC 0213.

**A file a loader owns is imported in the host's module graph.** `require`
calls the original `Kernel#require`, as `core_ext/kernel.rb:26` does, and
ruby-compat's `load_iseq_eval` asks zeitwerk for the import of a file a loader
has an autoload for (`setFileEvaluation`): the thunk the path-keyed table
`registerCompiledFiles` keeps when it holds the file, or a build's `imports`
thunk, both at generation 1 only; else `importer(url.href)`; else ruby-compat's
`loadImport`, which is `setLoadImporter`'s import when one is set and
ruby-compat's own `import()` otherwise. A table that came with an import of its
own (`registerCompiledFiles`' third argument) answers before either seam. A host whose application code runs in a module graph of
its own needs the table or `importer`: under vitest a test imports
`app/models/story.ts` through vite's graph, while `@blazetrails/zeitwerk` is an
externalized dependency whose own `import()` is Node's, so the class the loader
seats would be a second module instance the test never touched.
`@blazetrails/vite-plugin-trails`' `trailsPlugin`, which `trails new` adds to
`vite.config.ts`, fills the table: its `virtual:trails/autoload` module
registers an `import.meta.glob` of the application root, and its `transform`
imports that module from `config/application` and `config/environment`, so no
application file sets anything (RFC 0286). With the plugin active, a file under
the application root that a loader autoloads before any table is registered
raises. The plugin marks the root in `TRAILS_AUTOLOAD_TABLE` for a vitest
worker, and a child process that inherits the variable is not a worker and
ignores it. `autoloadPlugin()` with no root resolver, which only trails' own
vitest config uses, fills tables but marks no root: that project's root is the
repository, not an application. The virtual module also registers an `import()` in the
application's graph, so a reload, a repeated `Kernel#load`, and a file the
table misses go through that graph too. It declines a file outside the
application root or under `node_modules` (a package-shipped engine's
`app/models`), which ruby-compat's own `import()`, the host's, then loads: the
package it ships in is external to that graph.
`Loader#importer` and `setLoadImporter` remain as seams for a host without the
plugin until `importer-seams-are-deleted-once-trailmap-uses-the-plugin`. The
URL carries the reload generation, so a reload through `importer` goes through
it too.

**A host that can invalidate its graph reloads without a generation in the
URL.** `trails server` in server mode sets `Loader#invalidator`. `unload`
awaits it where it would install Node's resolve hook, handing it the test for
"a file under this loader's reloadable roots", and the host drops those modules
and registers its table again. Every later import then goes through the table,
or through its import, at the file's own URL: no `zeitwerk=` is stamped and no
resolve hook runs in that process. A `registerCompiledFiles` table that brings
its own import replaces the one registered for the same root.

**A loader with reloading disabled keeps each loaded file at the generation it
was loaded at.** `unload` leaves its constants seated and its files in
`$LOADED_FEATURES`, so a later static import of such a file must reach the same
module instance; a file the loader has not loaded, one that raised included, is
imported at the new generation (`Loader#_loadedGenerations`). Ruby loads a file
another one names through its autoload, so a file a loaded file's static import
evaluated is kept the same way: such a loader's `setup` installs the resolve
hook, which records what each file imports, and `unload` follows those imports
from `$LOADED_FEATURES` and keeps each file whose module evaluated.
`writeArtifacts` walks with the loader's own `autoloads`, so it holds
`Loader#mutex`.

`Config#tag` draws its random default on first read, not in the constructor:
workerd refuses random bytes while modules evaluate, which is when a bundled
application constructs its loaders.

trails' own suite cannot see the second instance, because its vitest
config aliases every package to its source; trailmap's suite is what found it.
`@noRailsEquivalent PERMANENT`.

## A namespace's body reaches its own children by ES import (`class Zoo; include ReptileHouse; end`)

Ruby seats `Zoo` when `class Zoo` opens, so `on_namespace_loaded` defines
`Zoo::ReptileHouse`'s autoload before the body runs, and `include ReptileHouse`
loads it synchronously
(`vendor/rails/v8.1.4.1/railties/test/application/initializers/load_path_test.rb:57-72`).
A JS class body runs while its module evaluates, before `require` sees the
export, and cannot await a load. Such a body is a module-eval read, so by
docs/porting/constant-resolution.md § "Call-time constant resolution" it is a plain ES import of the child file:
`import { ReptileHouse } from "./zoo/reptile-house.js"`. The loader adds
nothing for it: the eager load's later `require` of the child gets the same
module instance from the module cache and seats it at `Zoo::ReptileHouse`. That
holds past generation 1 and under a host `importer`: `zoo.ts` was itself loaded
through `importer`, so its static import resolves in the same graph, and after
a reload the resolve hook in `core-ext/kernel.ts` stamps `?zeitwerk=N` on every
file under a root, the static import's target included, so both reach one URL.
