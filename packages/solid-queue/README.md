## Hand-written entry points

`solid-queue:install` writes `bin/jobs`. If you write your own entry point, load job classes
with a dynamic `import()` after the boot:

<!-- typecheck:skip -->

```ts
import "../config/environment.ts";

await import("../app/jobs/index.ts");
```

`config/environment.ts` awaits `Trails.initializeBang()` at its top level, and a sibling static
import does not wait for that. A job class imported statically evaluates before the engine's
`solid_queue.active_job.extensions` initializer runs, and `this.limitsConcurrency` is not a
function. Ruby's `require` runs in sequence, so Rails has no such trap.

## Updating an existing `bin/jobs`

An app whose `bin/jobs` ends on `await Cli.start(rbArgv());` keeps running after `bin/jobs check` or
`bin/jobs help` while a connection is open, and prints a stack trace when `check` fails. Replace that
line, and add the two names to the `@blazetrails/ruby-compat` import:

<!-- typecheck:skip -->

```ts
import { File, SystemExit, exit, rbArgv } from "@blazetrails/ruby-compat";

try {
  await Cli.start(rbArgv());
} catch (error) {
  if (!(error instanceof SystemExit)) throw error;
  exit(error.status);
}
exit();
```
