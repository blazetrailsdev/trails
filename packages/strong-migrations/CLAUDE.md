# strong-migrations — Claude guide

Rules that bind only inside `packages/strong-migrations`. The repo-wide rules are in the
root [CLAUDE.md](../../CLAUDE.md). The design is RFC `0420-strong-migrations-gem-port`.

## Printed migrations are TypeScript

A message (`lib/error-messages.ts`) keeps the gem's words exactly. Whatever the reader
would paste or type is trails code:

| Ruby text                                                                 | trails text                                                              |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `class X < ActiveRecord::Migration[8.1]`                                  | `export class X extends Migration.get(8.1) {`                            |
| `disable_ddl_transaction!` in code                                        | `static { this.disableDdlTransactionBang(); }`                           |
| `add_index :users, :name, algorithm: :concurrently`                       | `await this.addIndex("users", "name", { algorithm: "concurrently" });`   |
| `safety_assured { remove_column … }`                                      | `await this.safetyAssured(async () => { await this.removeColumn(…); });` |
| `self.ignored_columns += ["name"]`                                        | `static { this.ignoredColumns = [...this.ignoredColumns, "name"]; }`     |
| `class User < ApplicationRecord`                                          | `export class User extends ApplicationRecord {`                          |
| `config.active_record.partial_inserts = false`                            | `this.config.activeRecord.partialInserts = false;`                       |
| `begin … ensure … end`                                                    | `try { … } finally { … }`                                                |
| `-> { ... }`                                                              | `() => "..."`                                                            |
| `sleep(0.01)` in a backfill                                               | `await new Promise((resolve) => setTimeout(resolve, 10));`               |
| a method named in a sentence (`change_table`, `disable_ddl_transaction!`) | its trails name                                                          |
| `safety_assured { ... } block` in a sentence                              | `safetyAssured(async () => { ... }) block`                               |
| `Rails console`, `config/application.rb`                                  | `Trails console`, `config/application.ts`                                |

Check names, message keys and placeholders are camelCase. An argument the Ruby call skips
is printed as `undefined`. Two tests hold this section:
`test/error-messages.trails.test.ts` applies the table to the gem's messages and requires
the result to equal ours, and `test/code-samples.trails.test.ts` type-checks each printed
migration and runs it with every check on.

## `WrappedConnection#send` is not ported

`lib/strong_migrations/schema_dumper.rb` overrides `send` so that a private method of the
wrapped connection can be called. trails has no private methods at run time and calls a
method by name directly (`docs/porting/dispatch.md` § "A dispatch by name is spelled
directly"), so `delegateMissingTo` already reaches every method.

## The application imports the trailtie

`strong_migrations.rb` requires `railtie` when `Rails::Railtie` is defined.
`@blazetrails/trailties` is an optional peer, so the root entry cannot import it. The
application imports `@blazetrails/strong-migrations/trailtie.js`, and
`strong-migrations:install` adds that line.
