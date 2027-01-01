# @blazetrails/activerecord-cli

The `ar` CLI, for using `@blazetrails/activerecord` without the rest of trails.
It plays the part of the `rails db:*` / `rails generate` tasks for a
standalone ActiveRecord project: `ar new` / `ar init` / `ar generate:*` /
`ar destroy:*` / `ar db:*` / `ar console` / `ar runner` / `ar typecheck` /
`ar models:dump`. It also ships the `trails-tsc` binary, the schema-aware `tsc`
that types models from `db/schema.ts`.

It is the tooling layer on top of `@blazetrails/activerecord`. The runtime
package carries no CLI dependency. A full trails application (`trails new`)
does not need this package's commands or its `trails-tsc` binary. It uses
`bin/trails db:...` and `bin/trails generate ...`, and type-checks with
`bin/trails build`, which calls this package's checker as a library.

## Install

None of the `@blazetrails/*` packages is on npm yet. Build them from a checkout
and link them into your project, as the
[root README's quickstart](../../README.md#quickstart) shows. Once published,
the split will be:

```sh
pnpm add -D @blazetrails/activerecord-cli   # tooling: dev dependency
pnpm add @blazetrails/activerecord          # runtime: prod dependency
pnpm add <driver>                           # one of: better-sqlite3 | pg | mysql2
```

## Quickstart

Verified on 2026-09-29 (`main` at `41b8c7edb7`, Node 24.16.0, SQLite), with
the packages linked from a checkout, and with no `TRAILS_ENV` or `NODE_ENV`
set:

```sh
ar new shop --driver better-sqlite3
cd shop
pnpm install
npx ar db:create
npx ar generate:model Product name:string price:integer
pnpm migrate
npx ar db:migrate:status
npx ar generate:manifest
npx ar db:schema:dump
```

```text
Created database '.../shop/db/development.sqlite3'
  create  .../shop/app/models/product.ts
  create  .../shop/db/migrate/20260929192331_create_products.ts
== 20260929192331 CreateProducts: migrating ===================================
-- createTable("products")
   -> 0.0090s
== 20260929192331 CreateProducts: migrated (0.0090s) ==========================
database: .../shop/db/development.sqlite3
 Status   Migration ID    Migration Name
--------------------------------------------------
   up     20260929192331  Create products
  write   .../shop/.trails/models/index.ts
Dumped schema to .../shop/db/schema.ts
```

Commands that load app code (`console`, `runner`, `db:migrate`, `db:seed`)
must run under the `tsx` loader, because models import each other with `.js`
specifiers. The generated `package.json` scripts do this: `pnpm migrate`,
`pnpm seed`, `pnpm console`, `pnpm runner <script.ts>`, or `pnpm ar <command>`
for any other command.

<!-- typecheck:skip -->

```ts
// try-runner.ts
import { Product } from "./.trails/models/index.js";

const p = await Product.createBang({ name: "Gadget", price: 7 });
console.log(p.id, await Product.count(), Product.where({ price: 7 }).toSql());
```

```sh
pnpm runner try-runner.ts
```

```text
1 1 SELECT "products".* FROM "products" WHERE "products"."price" = 7
```

For code that runs outside `ar` (a server, a worker), the generated `db.ts`
exports `connect()`, described under [Bootstrap](#bootstrap). It connects to
`development` when `TRAILS_ENV` and `NODE_ENV` are unset, as the `ar` commands do.

`ar typecheck` runs `trails-tsc`, and passes on a fresh project.

## Project layout

`ar new <name>` creates the directory and runs `ar init` in it. `ar init`
writes:

| Path                      | Purpose                                                                                         |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| `package.json`            | `ar` / `migrate` / `seed` / `console` / `runner` scripts (through `tsx`), the driver dependency |
| `tsconfig.json`           | AR-required compiler settings (merged if one exists)                                            |
| `config/database.ts`      | Connection config keyed by environment, like Rails' `config/database.yml`                       |
| `db/migrate/`             | Timestamped migration files                                                                     |
| `db/seeds.ts`             | Seed data loaded by `ar db:seed`                                                                |
| `.trails/models/index.ts` | Generated, gitignored manifest that registers every model class                                 |
| `db.ts`                   | A `connect()` helper for code that runs outside `ar`                                            |
| `.gitignore`              | Ignores `node_modules/`, `dist/`, `.trails/`, SQLite files                                      |

`ar db:schema:dump` later writes `db/schema.ts`, and `ar generate:model` writes
`app/models/<name>.ts`.

**`TRAILS_ENV`, not `NODE_ENV`.** The JS ecosystem treats `NODE_ENV` as a
build-time hint, so reusing it to select a database silently picks the wrong
environment in many setups. `ar` reads `TRAILS_ENV` first, then `NODE_ENV`,
then falls back to `development`.

## Commands

### Scaffolding

| Command                                      | Description                                                |
| -------------------------------------------- | ---------------------------------------------------------- |
| `ar new <app-name>`                          | Create directory + scaffold (does not run install)         |
| `ar init`                                    | Scaffold into the current directory                        |
| `ar generate:migration <Name> [field:type…]` | Emit `db/migrate/<ts>_<snake>.ts`                          |
| `ar generate:model <Name> [field:type…]`     | Emit model (with a `declare` per field) + create migration |
| `ar generate:manifest`                       | Scan `app/models/` and rewrite `.trails/models/index.ts`   |
| `ar destroy:migration <Name>`                | Delete the matching migration file                         |
| `ar destroy:model <Name>`                    | Delete model + its create migration                        |

### Database

| Command                             | Description                                           |
| ----------------------------------- | ----------------------------------------------------- |
| `ar db:create`                      | Create the database for the current `TRAILS_ENV`      |
| `ar db:drop`                        | Drop the database (production-protected)              |
| `ar db:migrate`                     | Run pending migrations                                |
| `ar db:rollback`                    | Roll back the last migration (`--step N` for N)       |
| `ar db:migrate:status`              | Show up/down status for each migration                |
| `ar db:version`                     | Print the current schema version                      |
| `ar db:seed`                        | Run `db/seeds.ts`                                     |
| `ar db:schema:dump`                 | Dump the current database schema to `db/schema.ts`    |
| `ar db:schema:load`                 | Load `db/schema.ts` into the database                 |
| `ar db:setup`                       | `db:create` + `db:schema:load` + `db:seed`            |
| `ar db:reset`                       | `db:drop` + `db:setup`                                |
| `ar db:prepare`                     | Idempotent setup — create if missing, migrate, seed   |
| `ar db:abort_if_pending_migrations` | Exit 1 if any migration is pending (pre-deploy check) |

### Runtime

| Command              | Description                                                   |
| -------------------- | ------------------------------------------------------------- |
| `ar console`         | REPL with `Base` + all models pre-loaded (prompt: `trails> `) |
| `ar runner <script>` | Run a script with models registered and connection open       |

### Tooling

| Command                | Description                                                                                                                                                                                                                                                     |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ar typecheck`         | Type-check models via `trails-tsc`                                                                                                                                                                                                                              |
| `ar models:dump`       | Emit one model class per table in `db/schema.ts`, with `belongsTo` / `hasOne` / `hasMany` / `hasAndBelongsToMany` from foreign keys and column names. `--schema`, `--out`, `--force`, `--only`, `--ignore`, `--strip-prefix`, `--strip-suffix`, `--inflections` |
| `ar generate:manifest` | Regenerate `.trails/models/index.ts` (also listed under Scaffolding)                                                                                                                                                                                            |

Pass `--help` to any command for its full option set.

### `ar models:dump`

For `author_addresses`, `authors` with two foreign keys to it, and an `archives`
table that has no primary key, `ar models:dump` prints:

```ts
// GENERATED by trails-models-dump from db/schema.ts.
// Do not edit by hand — re-run trails-models-dump to regenerate.
//
// 2 models, 4 associations from 2 of 3 foreign keys.
// SKIPPED archives: no primary key
// NO ASSOCIATION archives.author_id -> authors: archives is skipped

import { Base } from "@blazetrails/activerecord";

export class Author extends Base {
  static {
    this.belongsTo("authorAddress");
    this.belongsTo("authorAddressExtra", { className: "AuthorAddress" });
  }
}

export class AuthorAddress extends Base {
  static {
    this.hasMany("authorAddressAuthors", { className: "Author" });
    this.hasMany("authors", { foreignKey: "author_address_extra_id" });
  }
}
```

Association names are camelCase; table and column names stay as the database has
them. The header lists each foreign key of a dumped or skipped table that gives
no association. A table that `--only` or `--ignore` leaves out is not counted.

A foreign key with a unique index of its own, or that is also the primary key,
gives `hasOne` in place of `hasMany`. A foreign key that may be null gives
`optional: true`.

A table with no primary key whose only columns are two foreign keys is a join table.
It gives no model, but `hasAndBelongsToMany` on the two models it joins, with `joinTable`
when its name is not the one Rails derives. Any other table with no primary key is skipped.

It also writes the associations that only column names show. These are guesses, so check
them; the header counts them apart from those of foreign keys:

- A column `author_id` with no foreign key gives `belongsTo("author")`, and the
  `hasMany` or `hasOne` of the other side, when there is an `authors` table and the
  column has the type of its primary key. A default `id` is an `integer`
  in a schema that says `define<SQLite3Adapter>`, as `ar db:schema:dump` writes it in
  `db/schema.ts` for SQLite, and a `bigint` in any other. A `db/schema.js` names no
  adapter, so its default `id` is a `bigint` on SQLite too.
- A join table whose `_id` columns name a table, with no foreign key, gives
  `hasAndBelongsToMany` too, when the types match in the same way.
- A pair `subject_type` and `subject_id` gives
  `belongsTo("subject", { polymorphic: true })`. Write the `hasMany(…, { as: "subject" })`
  of the other side by hand. Its `subject_id` gives nothing else, even when there is
  a `subjects` table.

`--out models.ts` writes that one module. `--out app/models/`, a directory (one
that exists, or a path that ends in `/`), writes one file per model at the path
`ar generate:model` uses. Those files have no header: they are a start, and belong
to the app. A file that exists is skipped, unless you pass `--force`. Run
`ar generate:manifest` afterwards to register the models.

Use `trails-parity scaffold`, from `@blazetrails/app-parity`, when there is a Rails
app: its models declare more than a schema can. Use `ar models:dump` when there is
only a database.

Class names follow the app's inflections: the command loads
`config/initializers/inflections.ts` (or `.js`), and nothing else of the app.
`--inflections <path>` names another file.

It reads `db/schema.ts`, not SQL. For an app with only `db/structure.sql`, load
the SQL into a database and run `ar db:schema:dump` first.

## Registration: the generated manifest

Rails uses Zeitwerk + Ruby's `inherited` hook to auto-register model classes at
load time. TypeScript has no equivalent hook for ES modules. The solution is a
generated barrel:

<!-- typecheck:skip -->

```ts
// .trails/models/index.ts, as `ar generate:manifest` wrote it for the quickstart
// AUTO-GENERATED by @blazetrails/activerecord-cli. Do not edit by hand.
// Re-run `ar generate:manifest` (or `ar init`) to update.
import { TopLevel } from "@blazetrails/activesupport";
import { Product } from "../../app/models/product.js";

export const models = [Product] as const;
Object.assign(TopLevel, { Product });

export { Product };
```

Importing this file registers every model with ActiveRecord, so that
string class names in associations (`className:`, `through:`) resolve. `ar generate:manifest` keeps it current whenever you add
or remove a model file. It is build output under `.trails/`: gitignore it and
run `ar generate:manifest` after any model change (`ar init` runs it too);
never commit it.

The optional ESLint rule `blazetrails/manifest-complete` enforces the same
check at lint time.

## Programmatic API

```ts
import {
  init, // scaffold a project directory
  scanModels, // scan a directory for model exports
  renderManifest, // render an index.ts string from ModelEntry[]
  buildManifest, // scan + render in one step
  generateManifest, // scan + render + write to disk
  run, // dispatch an argv array (the CLI entry point)
  checkPendingMigrations, // resolve pending migrations for the current env
} from "@blazetrails/activerecord-cli";
```

**`checkPendingMigrations(cwd?: string): Promise<MigrationProxy[]>`**

Loads `config/database.ts` and the migration registry from `cwd` (defaults to
`process.cwd()`), connects to the primary database, and returns the list of
migrations that have not yet been applied. Returns `[]` when all migrations are
up to date. Suitable for pre-request or pre-deploy checks without shelling out
to `ar db:abort_if_pending_migrations`.

```ts
import { checkPendingMigrations } from "@blazetrails/activerecord-cli";

const pending = await checkPendingMigrations();
if (pending.length > 0) {
  throw new Error(`${pending.length} pending migrations — run ar db:migrate`);
}
```

## Bootstrap

`ar init` writes a `db.ts` with a `connect()` helper:

<!-- typecheck:skip -->

```ts
import { Base } from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";
import { loadDatabaseConfig } from "@blazetrails/activerecord-cli";
import { models } from "./.trails/models/index.js";

let connected = false;

export async function connect(): Promise<void> {
  if (connected) return;
  await loadDatabaseConfig(import.meta.dirname);
  await Base.establishConnection(`:${DatabaseTasks.env}`);
  await Promise.all(models.map((m) => m.loadSchema()));
  connected = true;
}
```

`loadDatabaseConfig` reads `config/database.ts` into `Base.configurations`, the
way Rails' railtie loads `config/database.yml`, and resolves `DatabaseTasks.env`:
`TRAILS_ENV` (or `NODE_ENV`), or `"development"` when neither is set, which is
`Rails.env`'s default. `establishConnection` with that env name raises
`AdapterNotSpecified` when the config has no entry for it. A bare
`Base.establishConnection()` resolves `DEFAULT_ENV` instead, which is
`default_env` when both vars are unset, as in Rails. In the quickstart project,
with `TRAILS_ENV` and `NODE_ENV` unset, this script printed `2`:

<!-- typecheck:skip -->

```ts
import { connect } from "./db.js";
import { Product } from "./.trails/models/index.js";

await connect();
await Product.createBang({ name: "Widget", price: 5 });
console.log(await Product.count());
```

## Typing a package's class macros

A package that adds a class macro to `Base`, as Devise adds `devise(...)`, can
tell `trails-tsc` and the editor what each call adds to the model, so the model
needs no `declare` lines or interface merges. It names a module in its own
`package.json`:

```json
{ "trails": { "modelMacros": "./dist/model-macros.js" } }
```

The module exports one function per macro. It takes the call's arguments and
the model, and returns what the call adds:

<!-- typecheck:skip -->

```ts
import type { ModelMacro } from "@blazetrails/activerecord-cli/type-virtualization";

const UNKNOWN = Symbol.for("@blazetrails/unknown-argument");

export const hasPaperTrail: ModelMacro = ([options]) => {
  const { versions = "versions" } =
    options === UNKNOWN ? { versions: UNKNOWN } : ((options ?? {}) as { versions?: unknown });
  return {
    interfaces: [{ from: "@acme/paper-trail", name: "Model.InstanceMethods" }],
    members: [
      ...(typeof versions === "string"
        ? [{ name: versions, type: 'import("@acme/paper-trail").Version[]' }]
        : []),
      { name: "paperTrailOptions", type: "object", static: true },
    ],
  };
};
```

- `interfaces` are merged into the model's instances. Give `typeArgument` for an
  interface that computes its members from one, such as
  `AASMMethods<{ state: "on"; event: "flip" }>`. Members the model or its
  superclass has are then left out, and the interface is not added to a model that
  extends the one from that package by hand. Give `included: true` for a concern, whose
  instance methods are added as `Included<…>` of it, in the same way. With `repeatable: true` it is added all the
  same, for a macro that adds the interface once per call and checks `writtenInterfaces`.
  Its `members` function takes the interface's type and returns members that the model
  declares over it.
- `members` are declared on its instances, or on the class with `static: true`. `readonly: true` makes one read-only.
  A member the model declares itself is left to the model.
  A static member named as the macro is left out when the class calls it only on
  `extend(this, …)`, which types it.
- `scopes` names scopes declared on the class and its relations. One that takes arguments
  is `{ name, params }`, such as `{ name: "withState", params: ["...states: string[]"] }`.
  One named like a class method of `Base` is left out.
- `associations` names associations the macro declares, each with its `kind`, such as
  `"hasMany"`, its `name` and its `className`. They are typed as the model's own are. One
  that the model declares or inherits is left as it is, and so is one whose class is not a
  model. For a class the call was given, pass on the argument itself as the `className`
  (see `partialCalls` below), so that it is found by its file and not by its name.
- `stringAttributes` names attributes that read a string though their column is an integer.
- `unlessDefined: true` also leaves out a scope or static member when the model or a
  superclass writes a `scope` or static member of that name, for a macro that checks
  `respondTo` first, as `aasm` does.
- `imports` names packages whose declarations the types need, such as one that
  augments another's module.

A macro can also return a list of these, which are declared in order.

A macro named `include` is called for each module of a package that a model includes, in
its static block, after the class or through a concern of the app. Its one argument is the
module, which `partialCalls` has as the name of the package and the module's name in it, such as
`"@blazetrails/discard#Discard.Model"`, under `Symbol.for("@blazetrails/constant")`. A module that
the app re-exports from a file of its own, or holds in a `const`, is found as well.

Strings, numbers, booleans, `null`, `undefined`, arrays and options objects are read
from the source. Anything else, such as a variable, arrives as the symbol
`Symbol.for("@blazetrails/unknown-argument")`, so leave out what depends on it.

A block, which is a function written as an argument of the call, arrives as a
function that returns the calls made on the block's first parameter, each a `name`
and its `args`, read the same way. For `this.aasm((aasm) => { aasm.state("on"); })`,
`args[0]()` is `[{ name: "state", args: ["on"] }]`.

The second argument has the model's `className`, the arguments of each of the
macro's `calls` on the class, and the `inheritedCalls` of its superclasses, topmost
first. A macro whose calls build on each other, as when `aasm` reopens a machine,
can return everything for the first (`args === calls[0]`) and nothing for the rest.

It also has the class's `superName`, the name of its `baseClass`, which is the topmost
class above it that is not abstract or the class itself, with its namespace
(`"Billing::Invoice"`) when the constant table has it, and what a macro needs to read more of its source:

- `partialCalls` are the same calls, where an argument that can be read in part is not the
  unknown symbol. An options object has the entries that were read, and under the unknown
  symbol a list with `[value]` for each computed key and `[]` for each spread. A method call,
  such as `any.except("on")`, is an object with its `name` and `args` under
  `Symbol.for("@blazetrails/method-call")`, and so is `new Map([…])`, whose name is `Map`.
  A class that the file declares or imports is an object with the file that declares it and
  its name there, such as `"/app/models/billing/audit.ts#Audit"`, under
  `Symbol.for("@blazetrails/constant")`.
- `writtenInterfaces` are the types the model's own `interface` lines extend, each with its
  `name` and the string literals in its type argument, its `shape`.
- `superclasses` has the `partialCalls` and `writtenInterfaces` of each superclass, topmost
  first.

The packages read are those in the
app's `package.json`, and the package itself, so that its own type tests see its
macros. Several may register the same macro, and what they return
is combined. The module is loaded with `require`, so it cannot use top-level
`await`. A module that is not there, as in a workspace package you have not built,
is skipped without a message.

## Architecture / design choices

- **Generated manifest, not autoload.** ES module loading is static and
  asynchronous — there is no reliable runtime hook equivalent to Ruby's
  `inherited`. A generated barrel is deterministic and tree-shakeable, and is
  build output under `.trails/`, never committed.

- **`TRAILS_ENV`, not `NODE_ENV`.** `NODE_ENV` is a build-time optimization
  flag in the JS ecosystem (tree-shaking, minification). Using it to pick a
  database connection silently selects the wrong environment when bundlers or
  test runners override it. `TRAILS_ENV` is explicit and unambiguous.

- **Runtime / tooling split.** `@blazetrails/activerecord` is a pure runtime
  package with no CLI dependency. `@blazetrails/activerecord-cli` owns all
  tooling (codegen, schema introspection, REPL, type-checker delegation). This
  split prevents the CLI and its dependencies (TypeScript compiler API, node
  readline, etc.) from landing in production bundles.

- **Lazy async reflection (`ensureSchemaLoaded`).** The class-level query and
  persistence paths await a one-shot schema-load gate, so most consumers do not
  need to call `loadSchema()` explicitly. Association creates reflect their
  target the same way. One edge remains, and it is accepted: attributes on
  `new Model()` before any query has fired read an empty attribute set, since
  the common path is query-first.

- **`_abstractClass` as per-class own-property.** Rails sets
  `self.abstract_class = true` on the declaring class, not on a shared
  prototype. The TS port mirrors this with a static own-property so subclasses
  do not inherit the flag — Rails parity.

- **`ar new` does not run `pnpm install` or `git init`.** These are
  side-effects the user controls. The command prints the next-step commands
  instead of running them.

- **`ar init` merges `tsconfig.json`, never overwrites.** Required compiler
  settings are merged JSONC-aware; conflicting keys are preserved and reported
  as warnings. Pass `--force` to overwrite.

- **`db:abort_if_pending_migrations` for deploy gates.** Designed as a
  zero-dependency pre-deploy health check — connects, checks, prints, exits.
  No application server needs to be running.

- **Driver selection at scaffold time.** `--driver` writes the adapter key
  into `config/database.ts` and the driver into `package.json`'s
  `dependencies`, so `pnpm install` pulls the right native module.

## Testing

The package has unit tests co-located with source files (`*.test.ts`) and
end-to-end suites under `src/__e2e__/` covering the happy path for each
supported driver:

- `src/__e2e__/sqlite-happy-path.test.ts`
- `src/__e2e__/postgres-happy-path.test.ts`
- `src/__e2e__/mysql-happy-path.test.ts`

E2E suites exercise `ar init → ar db:migrate → ar db:version` against a real
database in a temp directory, and CI runs them against SQLite, PostgreSQL and
MySQL. The SQLite suite also runs `db:create` → `db:migrate` with `TRAILS_ENV`
and `NODE_ENV` unset, to pin the `development` default.

## Versioning / stability

Pre-release. Command names, option flags, and programmatic API surface are
still evolving. No backwards-compatibility promises before 1.0.
