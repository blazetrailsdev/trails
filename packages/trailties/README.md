# @blazetrails/trailties

The trails port of Rails' railties: the `trails` command, generators, and the
application boot.

## Running under Bun

Node is the primary runtime. Bun **1.3 or later** is a second runtime
(RFC 0252). The `trails` bin keeps its `#!/usr/bin/env node` shebang, which
Bun honours, so pass `--bun` to run it on Bun instead of Node:

```sh
bun --bun trails new blog    # from an installed @blazetrails/trailties
bunx --bun trails new blog   # without installing it first
```

Commands that boot the application (`bun --bun trails db:migrate`,
`bun --bun trails server`, `bun --bun trails test`) do not work on Bun yet; see
below.

Packages are still installed with pnpm; `bun install` is not supported.

Under Bun, `adapter: sqlite3` in `config/database.yml` uses `bun:sqlite`
(better-sqlite3 is a V8 addon Bun cannot load), so the file does not change.
`bun:sqlite` registers no user-defined SQL functions, aggregates or
authorizer, and always accepts double-quoted string literals.

Zeitwerk reloads on Bun 1.4.0 or newer, through a `Bun.plugin` resolver;
an older Bun raises `NotImplementedError` naming the floor. A generated
application does not boot under Bun yet, until RFC 0252's
`bun-generated-app-boot-active-job-options-toh` lands.
