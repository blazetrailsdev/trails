# @blazetrails/app-parity

Reports how much of a Rails application its trails port covers. It reads both
sides from source: neither application is booted, and the Rails one needs no
`bundle install`.

```sh
pnpm add -D @blazetrails/app-parity
```

It needs `ruby` 3.3 or later on `PATH`, with `prism`, which that Ruby ships.

Describe the comparison in `parity.config.ts` at the root of the trails app.
Paths are relative to the file:

```ts
import { defineParityConfig } from "@blazetrails/app-parity";

export default defineParityConfig({
  rails: { root: "../my-rails-app" },
  port: { root: "." },
  levels: {
    models: {
      floor: 80,
      exclude: [{ path: "app/models/legacy_import.rb", reason: "deleted after cutover" }],
    },
    views: { paths: ["app/views/**", "app/helpers/**", "app/components/**"] },
  },
});
```

`name` sets the name the report prints; it defaults to the port's directory.

```sh
pnpm trails-parity                 # one line per level, and the overall share
pnpm trails-parity --level models  # one level's files and items
pnpm trails-parity api --missing   # one surface, listing what is missing
pnpm trails parity --json          # the same tool, as a trails command
```

Every item is counted in one level, by the path of its Rails file:

| Level         | Rails paths                                                      |
| ------------- | ---------------------------------------------------------------- |
| `schema`      | `db/*schema.rb`, `db/*structure.sql`, `db/*migrate/**`           |
| `models`      | `app/models/**`                                                  |
| `controllers` | `app/controllers/**`                                             |
| `routes`      | `config/routes.rb`, `config/routes/**`                           |
| `views`       | `app/views/**`, `app/helpers/**`                                 |
| `jobs`        | `app/jobs/**`, `app/mailers/**`, `app/channels/**`               |
| `gems`        | `Gemfile.lock`                                                   |
| `config`      | `config/application.rb`, `config/{environments,initializers}/**` |
| `tests`       | `test/**`, `spec/**`                                             |
| `other`       | what no other level claims                                       |

Only `db/schema.rb` and the `.rb` files under `app/`, `lib/` and `test/` are read
so far, so the `routes`, `gems` and `config` levels have no items yet and print
`n/a`.

A level's `paths` replaces its globs; two levels that claim one file are an
error. `floor` makes a run without `--json` exit 1 when the level's share is
lower, unless the level has nothing to count, which the run says instead.
`--min-api`, `--min-tests` and `--min-schema` override `floors.api` and the `tests`
and `schema` floors. The
overall share weighs each level by its item count.

`exclude` (`{ path, item?, reason }`, with `item` as `--level` prints it, such as
`Book#cover_url`) and `disabled` (`{ reason }`) take items out of the count.
Each is debt: the report prints how many there are, and `strict` counts them as
missing. An `exclude` entry that matches no item of its level is listed.

`surfaces` and `floors`, keyed `api`, `tests`, `models`, `schema` and `deps`, are
accepted as aliases: a level that `surfaces` leaves out is `disabled`, and a
floor sets its level's `floor` (`api` sets the floor of the whole surface).

Items are found the same way in every level:

| Surface  | Rails side                                     | trails side                                     |
| -------- | ---------------------------------------------- | ----------------------------------------------- |
| `api`    | each `def` and `scope` under `app/` and `lib/` | the member of that name in the file it ports to |
| `tests`  | each `test "…"` and `def test_*` under `test/` | the `it` / `test` title in the file it ports to |
| `schema` | each statement and column of `db/schema.rb`    | the same one in `db/schema.ts`                  |

Methods a macro generates (`attr_*`, `delegate`, associations, `enum`) are not
counted on either side. `--min-api <pct>`, `--min-tests <pct>` and
`--min-schema <pct>` exit 1 below that share.

The `schema` surface compares two dumps, not two databases: `db/schema.rb` and the
`db/schema.ts` that `ar db:schema:dump` writes. Its items are the schema version
and each table, column, index, foreign key, extension and other statement. One
that both sides have with different options is listed with them, such as
`users.role [null: false → true]`, and counts as not ported. Order, comments and
the names of indexes and constraints are not compared. An app that keeps
`db/structure.sql` instead gets one line saying the surface is unsupported.
An unversioned `ActiveRecord::Schema.define` is read as the Rails version in
`Gemfile.lock` reads it. Reading `db/schema.ts` needs
`@blazetrails/activerecord-cli` in the port, and a schema with foreign keys,
`create_join_table` or `t.references` needs `@blazetrails/activesupport`.

The package also holds the Ruby to TypeScript naming rules and the test-title
extractor that `@blazetrails/parity` uses. It ships its TypeScript source, which
the `trails-parity` command loads through `tsx`.
