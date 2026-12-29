# @blazetrails/ember-cli-trails

Builds and serves [EmberCLI](https://cli.emberjs.com/) applications from a
Trails application. It is the port of three Ruby gems:

- [ember-cli-rails](https://github.com/tricknotes/ember-cli-rails) 0.14.4
- [ember-cli-rails-assets](https://github.com/tricknotes/ember-cli-rails-assets)
  0.9.2, at `@blazetrails/ember-cli-trails/assets`
- [html_page](https://github.com/seanpdoyle/html_page) 0.1.0, at
  `@blazetrails/ember-cli-trails/html-page`

## Install

```sh
pnpm add @blazetrails/ember-cli-trails
trails generate ember:init
```

The generator writes an initializer that expects the Ember application in
`frontend/`:

```ts
// config/initializers/ember.ts
import { EmberCli } from "@blazetrails/ember-cli-trails";

EmberCli.configure((c) => {
  c.app("frontend");
});
```

An application generated with `ember-cli` before 6.8 also needs
[ember-cli-rails-addon](https://github.com/rondale-sc/ember-cli-rails-addon/).
A Vite-based one (6.8 and later) must not install it.

## Options

| Option           | What it does                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| `path`           | Where the Ember application is. The default is its name, in the Trails root                       |
| `packageManager` | `"npm"` (the default), `"yarn"` or `"pnpm"`                                                       |
| `npmPath` …      | The executable, when it is not on `$PATH`. Also `yarnPath`, `pnpmPath`, `bowerPath` and `teePath` |
| `silent`         | `true` quiets the build                                                                           |
| `devServer`      | `false`, or the `host`, `port`, `timeout` and `origin` of Vite's development server               |
| `deploy`         | A deployment strategy class, or an object of one per environment                                  |

## Mount

```ts
// config/routes.ts
import { Trails } from "@blazetrails/trailties";

Trails.application!.routes().draw(function () {
  this.mountEmberApp("frontend", { to: "/" });
});
```

Every HTML request under `to` renders the Ember application. The other options
are those of a route, so `controller` and `action` replace the default
`EmberCli::EmberController#index`.

A page of your own renders the application with `renderEmberApp`. Render it with
no layout, because it writes the whole document. The view's blocks are `async`
and what they write is awaited:

```erb
<%= await renderEmberApp("frontend", async (head, body) => { %>
  <% await head.append(async () => { %>
    <%= await csrfMetaTags() %>
  <% }) %>
  <% await body.append(() => { %>
    <p>Written by Trails</p>
  <% }) %>
<% }) %>
```

## Develop

In `development` a Vite-based application is served by Vite's own development
server, which starts on the first request and stops when Trails exits. A classic
application is built with `ember build --watch`. Output goes to
`log/ember-<app>.<environment>.log`.

| Task            | What it does                               |
| --------------- | ------------------------------------------ |
| `ember:install` | Installs each Ember application's packages |
| `ember:compile` | Builds each Ember application              |
| `ember:test`    | Runs each Ember application's test suite   |

`EMBER_ENV` names the environment Ember builds for. `SKIP_EMBER` skips the
build, and with it the `ember:compile` step of `assets:precompile`.

The Ember process always gets `TRAILS_ENV`, so an Ember application can tell
whether Trails runs it. This is the gem's `RAILS_ENV`: rename it in the
`config/environment.js` of an application that moves from Rails.

`trails generate ember:heroku` writes the root `package.json` a Heroku deploy
reads. It overwrites nothing without asking, but a Trails application already
has a root `package.json`: merge the two by hand.

## Asset helpers

`@blazetrails/ember-cli-trails/assets` adds helpers that write the Ember
application's tags into a layout of your own. Prefer `renderEmberApp`: the gem
this comes from is deprecated.

```ts
import "@blazetrails/ember-cli-trails/assets";
```

```erb
<%= await includeEmberScriptTags("frontend") %>
<%= await includeEmberStylesheetTags("frontend") %>
```

A Vite-based application uses `includeEmberScriptTags` alone. Mount the assets
with `this.mountEmberAssets("frontend", { to: "/" })` at the end of the routes
where `mountEmberApp` is not used.

## Test

`bin/setup-ember` clones and installs the Ember applications the browser tests
use. Then run `pnpm vitest run --project ember` from the repository root.
