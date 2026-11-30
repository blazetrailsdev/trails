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
