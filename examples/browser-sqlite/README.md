# browser-sqlite

The trails blog (`packages/website/playground/templates/blog`) running in a browser tab on
SQLite (sql.js), and nothing else: no editor, files, console or sharing. It boots with the
playground's runtime, imported from `@blazetrails/website/playground/runtime/*`, and its Vite
config is the runtime's (`@blazetrails/website/playground/vite-plugins`).

```sh
pnpm --filter @blazetrails/trailties run build:templates
pnpm --filter @blazetrails/example-browser-sqlite dev
pnpm --filter @blazetrails/example-browser-sqlite smoke
```

State lives in the tab: reloading the page seeds a fresh database.
