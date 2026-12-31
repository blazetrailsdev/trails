# @blazetrails/vite-plugin-trails

The Vite plugin that hosts a trails application. `trails new` adds it to the
generated `vite.config.ts`:

```ts
import { trailsPlugin } from "@blazetrails/vite-plugin-trails";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [trailsPlugin()],
});
```

With no options, `trailsPlugin()` supplies the application's autoload import
graph, which is what vitest needs to boot the application. Two options do more:

- `server: true` makes `trails server` load the application through Vite's
  module runner and serve it, the client assets and HMR from one origin. It also
  rebuilds a changed view. `trails new --dev-server=in-process` generates this.
- `target` makes `vite build` build the application, for `"node"`,
  `"cloudflare-worker"` or `"serverless-lambda"`.

The client build includes the `"app/assets"` paths of the application and of every
engine when `bin/vite build` or `trails assets:precompile` runs it, because they
boot the application, which knows them. A bare `vite build` includes only the
`app/assets` directory at the application's root: it leaves out the engines' and
any other directory the application's `"app/assets"` path names, and warns.

The dev server serves files in the workspace the application belongs to, and the
`app/assets` of every engine, linked from outside it or not. `bin/vite dev` and
`trails server` boot the application, which knows its engines; a bare `vite` does not.

The `"cloudflare-worker"` and `"serverless-lambda"` bundles have no file system,
so the build puts the locale files in them: the `config/locales` of the
application and its engines, and every `.js` or `.ts` file that a trailtie's
initializer adds to `I18n.loadPath()`, as `@blazetrails/trails-i18n` does. The
list is the one of the environment the build runs in. An application that sets
`config.i18n.availableLocales` per environment needs a build in that environment
(`TRAILS_ENV=production vite build`).

They have no `node_modules` either. Where a bundled package finds another with
`createRequire(import.meta.url).resolve("<package>/package.json")`, as
`Pagy.Calendar.localizeWithTrailsI18nGem` finds `@blazetrails/trails-i18n`, the
build answers with the path that package has in the bundle. A package that is not
installed at build time is still not found.

The package also exports `DevServer`, the Rackup handler named `vite`. Its
`/runtime` entry holds the fetch-to-Rack bridge the one-bundle targets use, and
imports no `vite`.

## Replacing `trailsEsbuildPreset`

`@blazetrails/trailties/esbuild` and its `trailsEsbuildPreset` are removed.
Build with `vite build` and `trailsPlugin({ target })` instead:

- `trailsEsbuildPreset("workerd")` is `target: "cloudflare-worker"`. It builds
  `worker/index.ts` as `dist/worker.js`.
- `trailsEsbuildPreset("node")` is `target: "serverless-lambda"`. It builds
  `serverless/lambda.ts` as `dist/handler.mjs` and its chunks; name your own
  file with `entry`.
- `options.url` has no replacement. A Worker bundle's `import.meta.url` is
  always `file:///bundle/worker.js`.

## Why this is a Vite-only plugin

Vite's [plugin conventions](https://vite.dev/guide/api-plugin) reserve the
`vite-plugin-` prefix for a plugin that works only in Vite, and ask it to say
why. This one is built on parts of Vite that Rollup and Rolldown do not have:

- `import.meta.glob`, which Vite expands, builds the autoload import graph.
  `trailsPlugin()` with no options depends on it.
- `configureServer` mounts the Rack application as dev-server middleware and
  forwards WebSocket upgrades to it.
- The module runner (`createRunnableDevEnvironment`) evaluates the application
  inside the `trails server` process.
- `hotUpdate` sees a change to an application file.
- Environments (`configEnvironment`, `this.environment`) keep the `ssr` graph,
  which holds the application, apart from the `client` graph.

## Renamed from `@blazetrails/vite-server-trails`

This package was published as `@blazetrails/vite-server-trails` up to
`0.1.0-alpha0.12`. `@blazetrails/trailties` and `@blazetrails/zeitwerk` at that
version look for the old name, so switch only when you upgrade every
`@blazetrails/*` package to a later release. Then replace the name in
`package.json` and `vite.config.ts`; the exports are the same.
