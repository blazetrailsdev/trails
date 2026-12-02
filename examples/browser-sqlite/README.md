# browser-sqlite

A trails blog that runs entirely in a browser tab, on SQLite through sql.js. The app is an
ordinary trails app (`app/`, `config/`, `db/`). `web/` is the page that boots it with
`@blazetrails/browser-runtime`, and it has no editor, files, console or sharing. The website
playground opens this same app as its Blog example.

```sh
pnpm --filter @blazetrails/trailties run build:templates
pnpm --filter @blazetrails/example-browser-sqlite dev
pnpm --filter @blazetrails/example-browser-sqlite smoke
```

State lives in the tab: reloading the page seeds a fresh database.

`pnpm typecheck` runs `trails-tsc --schema db/schema.ts` on `web/tsconfig.json`, the standalone
checker from `@blazetrails/activerecord-cli`. The app boots in the page, so it has no `bin/trails`
to run `trails build` with, and the models are all the check needs.
