# inertia — Claude guide

Rules that bind only inside `packages/inertia`. The repo-wide rules, the fidelity
standard and the pre-PR checklist are in the root [CLAUDE.md](../../CLAUDE.md).
The design is RFC `0282-inertia-rails-port`.

## The engine's `app/` files are under `lib/app/`

`app/controllers`, `app/channels` and `app/jobs` of the gem are `lib/app/<dir>`. The view
stays in `app/views`, where `trails-tsc-views` builds it. The module is `InertiaRails`, as
in the gem.

## The default component dasherizes the action

`render({ inertia: true })` in `Admin::BlogPostsController#showDetails` renders
`admin/blog_posts/show-details`: `controllerPath` as Rails spells it, then the action as a
file name. The page templates of the generators write the same path.

## Prop keys go over the wire verbatim

An option key is camelCase (`matchOn`, `encryptHistory`). A prop key is the app's, and
nothing translates it.

## Vitest loads only from `lib/rspec.ts`

`lib/index.ts` never imports it. An app imports the matchers from
`@blazetrails/inertia/testing/vitest`.

## The SSR server is a `config/puma.ts` plugin

`Plugins.find` cannot map `inertia_ssr` to this package, so the app's `config/puma.ts`
imports `@blazetrails/inertia/puma/plugin/inertia-ssr` before it calls
`this.plugin("inertia_ssr")`.

## Page props are typed by declaration merging

`InertiaPages` (`lib/page-props.ts`) has no counterpart in the gem. A page it does not
name stays untyped, so an app can register its pages one at a time.

## Generator templates

Every template that `template` renders ends in `.tt`, stylesheets and images included:
`trails-tsc-views build-templates` compiles those files alone.

An app's `tsconfig.json` is its server's. `inertia:install --typescript` leaves it, excludes
the pages from it, and writes the pages' settings to `tsconfig.app.json`.
