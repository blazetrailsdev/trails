# @blazetrails/strong-migrations

Stops a migration that would lock a large table or break the running app, and prints a
safer way to write it. It is the port of the Ruby
[strong_migrations](https://github.com/ankane/strong_migrations) gem 3.0.0, for
PostgreSQL, MySQL and MariaDB.

## Install

```sh
pnpm add @blazetrails/strong-migrations
bin/trails generate strong-migrations:install
```

The generator writes `config/initializers/strong-migrations.ts` and adds
`import "@blazetrails/strong-migrations/trailtie.js";` to `config/application.ts`, which
gives the app the package's task.

The `ar` command loads `config/database.ts` and no initializers. If you run migrations
with it, import the package there:

```ts
import "@blazetrails/strong-migrations";
```

## How it works

A dangerous migration fails with a message such as:

```text
=== Dangerous operation detected #strong_migrations ===

Active Record caches attributes, which causes problems
when removing columns. Be sure to ignore the column:

export class User extends ApplicationRecord {
  static {
    this.ignoredColumns = [...this.ignoredColumns, "name"];
  }
}

Deploy the code, then wrap this step in a safetyAssured(async () => { ... }) block.

export class RemoveColumn extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.safetyAssured(async () => { await this.removeColumn("users", "name"); });
  }
}
```

An operation counts as dangerous if it blocks reads or writes for more than a few seconds
once it has its lock, or if it is likely to cause errors in the app.

## Checks

Dangerous operations on any database:

- [removing a column](#removing-a-column)
- [changing the type of a column](#changing-the-type-of-a-column)
- [renaming a column](#renaming-a-column)
- [renaming a table](#renaming-a-table)
- [creating a table with the force option](#creating-a-table-with-the-force-option)
- [adding an auto-incrementing column](#adding-an-auto-incrementing-column)
- [adding a stored generated column](#adding-a-stored-generated-column)
- [adding a foreign key](#adding-a-foreign-key)
- [adding a check constraint](#adding-a-check-constraint)
- [executing SQL directly](#executing-sql-directly)
- [backfilling data](#backfilling-data)

Postgres-specific checks:

- [adding an index non-concurrently](#adding-an-index-non-concurrently)
- [adding a reference](#adding-a-reference)
- [adding a unique constraint](#adding-a-unique-constraint)
- [adding an exclusion constraint](#adding-an-exclusion-constraint)
- [adding a json column](#adding-a-json-column)
- [adding a column with a volatile default value](#adding-a-column-with-a-volatile-default-value)
- [setting NOT NULL on an existing column](#setting-not-null-on-an-existing-column)
- [renaming an enum value](#renaming-an-enum-value)
- [renaming a schema](#renaming-a-schema)

MySQL and MariaDB-specific checks:

- [using the COPY algorithm](#using-the-copy-algorithm)
- [adding a column with an expression default value](#adding-a-column-with-an-expression-default-value)

Best practices:

- [keeping non-unique indexes to three columns or less](#keeping-non-unique-indexes-to-three-columns-or-less)

You can also add [custom checks](#custom-checks) or [turn specific checks off](#turning-checks-on-and-off).

The checks for enforcing a constraint and for the `lock` option need an Active Record 8.2
feature, so they do nothing until trails has it.

### Removing a column

#### Bad

Active Record caches database columns at runtime, so if you drop a column, it can cause exceptions until your app reboots.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class RemoveSomeColumnFromUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.removeColumn("users", "some_column");
  }
}
```

#### Good

1. Tell Active Record to ignore the column from its cache

<!-- typecheck:setup
import { Base } from "@blazetrails/activerecord";
declare class ApplicationRecord extends Base {}
-->

```ts
export class User extends ApplicationRecord {
  static {
    this.ignoredColumns = [...this.ignoredColumns, "some_column"];
  }
}
```

2. Deploy the code
3. Write a migration to remove the column (wrap in `safetyAssured` block)

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class RemoveSomeColumnFromUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.removeColumn("users", "some_column");
    });
  }
}
```

4. Deploy and run the migration
5. Remove the line added in step 1

### Changing the type of a column

#### Bad

Changing the type of a column causes the entire table to be rewritten. During this time, reads and writes are blocked in Postgres, and writes are blocked in MySQL and MariaDB.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class ChangeSomeColumnType extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.changeColumn("users", "some_column", "new_type");
  }
}
```

Some changes don't require a table rewrite and are safe in Postgres:

| Type          | Safe Changes                                                                                |
| ------------- | ------------------------------------------------------------------------------------------- |
| `cidr`        | Changing to `inet`                                                                          |
| `citext`      | Changing to `text` if not indexed, changing to `string` with no `limit` if not indexed      |
| `datetime`    | Increasing or removing `precision`, changing to `timestamptz` when session time zone is UTC |
| `decimal`     | Increasing `precision` at same `scale`, removing `precision` and `scale`                    |
| `interval`    | Increasing or removing `precision`                                                          |
| `numeric`     | Increasing `precision` at same `scale`, removing `precision` and `scale`                    |
| `string`      | Increasing or removing `limit`, changing to `text`, changing to `citext` if not indexed     |
| `text`        | Changing to `string` with no `limit`, changing to `citext` if not indexed                   |
| `time`        | Increasing or removing `precision`                                                          |
| `timestamptz` | Increasing or removing `limit`, changing to `datetime` when session time zone is UTC        |

And some in MySQL and MariaDB:

| Type     | Safe Changes                                                                                                                                                                                                                |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `string` | Increasing `limit` from under 63 up to 63, increasing `limit` from over 63 to the max (the threshold can be different if using an encoding other than `utf8mb4` - for instance, it's 85 for `utf8mb3` and 255 for `latin1`) |

#### Good

A safer approach is to:

1. Create a new column
2. Write to both columns
3. Backfill data from the old column to the new column
4. Move reads from the old column to the new column
5. Stop writing to the old column
6. Drop the old column

### Renaming a column

#### Bad

Renaming a column that's in use will cause errors in your application.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class RenameSomeColumn extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.renameColumn("users", "some_column", "new_name");
  }
}
```

#### Good

A safer approach is to:

1. Create a new column
2. Write to both columns
3. Backfill data from the old column to the new column
4. Move reads from the old column to the new column
5. Stop writing to the old column
6. Drop the old column

### Renaming a table

#### Bad

Renaming a table that's in use will cause errors in your application.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class RenameUsersToCustomers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.renameTable("users", "customers");
  }
}
```

#### Good

A safer approach is to:

1. Create a new table
2. Write to both tables
3. Backfill data from the old table to the new table
4. Move reads from the old table to the new table
5. Stop writing to the old table
6. Drop the old table

### Creating a table with the force option

#### Bad

The `force` option can drop an existing table.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class CreateUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.createTable("users", { force: true }, (t) => {
      t.string("name");
    });
  }
}
```

#### Good

Create tables without the `force` option.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class CreateUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.createTable("users", (t) => {
      t.string("name");
    });
  }
}
```

If you intend to drop an existing table, run `dropTable` first.

### Adding an auto-incrementing column

#### Bad

Adding an auto-incrementing column (`serial`/`bigserial` in Postgres and `AUTO_INCREMENT` in MySQL and MariaDB) causes the entire table to be rewritten. During this time, reads and writes are blocked in Postgres, and writes are blocked in MySQL and MariaDB.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddIdToCitiesUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addColumn("cities_users", "id", "primary_key");
  }
}
```

With MySQL and MariaDB, this can also [generate different values on replicas](https://dev.mysql.com/doc/refman/9.7/en/replication-features-auto-increment.html) if using statement-based replication.

#### Good

Create a new table and migrate the data with the same steps as [renaming a table](#renaming-a-table).

### Adding a stored generated column

#### Bad

Adding a stored generated column causes the entire table to be rewritten. During this time, reads and writes are blocked in Postgres, and writes are blocked in MySQL and MariaDB.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddSomeColumnToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addColumn("users", "some_column", "virtual", {
      type: "string",
      as: "...",
      stored: true,
    });
  }
}
```

#### Good

Add a non-generated column and use callbacks or triggers instead (or a virtual generated column).

### Adding a foreign key

Made safe by [`safeByDefault`](#safe-by-default) on Postgres.

#### Bad

Adding a foreign key blocks writes on both tables.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddForeignKeyOnUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addForeignKey("users", "orders");
  }
}
```

or

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddReferenceToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addReference("users", "order", { foreignKey: true });
  }
}
```

#### Good - Postgres

Add the foreign key without validating existing rows:

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddForeignKeyOnUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addForeignKey("users", "orders", { validate: false });
  }
}
```

Then validate them in a separate migration.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class ValidateForeignKeyOnUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.validateForeignKey("users", "orders");
  }
}
```

#### Good - MySQL and MariaDB

If you are 100% sure all rows are valid and migrations do not use a connection pooler, you can add the foreign key without validating existing rows:

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddForeignKeyOnUsers extends Migration.get(8.1) {
  async up(): Promise<void> {
    await this.safetyAssured(async () => {
      try {
        await this.execute("SET SESSION foreign_key_checks = 0");
        await this.addForeignKey("users", "orders");
      } finally {
        await this.execute("SET SESSION foreign_key_checks = 1");
      }
    });
  }

  async down(): Promise<void> {
    await this.removeForeignKey("users", "orders");
  }
}
```

### Adding a check constraint

Made safe by [`safeByDefault`](#safe-by-default) on Postgres.

#### Bad

Adding a check constraint blocks reads and writes in Postgres and blocks writes in MySQL and MariaDB while every row is checked.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddCheckConstraint extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addCheckConstraint("users", "price > 0", { name: "price_check" });
  }
}
```

#### Good - Postgres

Add the check constraint without validating existing rows:

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddCheckConstraint extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addCheckConstraint("users", "price > 0", { name: "price_check", validate: false });
  }
}
```

Then validate them in a separate migration.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class ValidateCheckConstraint extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.validateCheckConstraint("users", { name: "price_check" });
  }
}
```

#### Good - MySQL and MariaDB

There is no known safe way to do this (check constraints can be added with `NOT ENFORCED`, but enforcing blocks writes).

### Executing SQL directly

The package can't ensure safety for raw SQL statements. Make really sure that what you're doing is safe, then use:

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class ExecuteSQL extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.execute("...");
    });
  }
}
```

### Backfilling data

Note: this package does not detect dangerous backfills.

#### Bad

Active Record creates a transaction around each migration, and backfilling in the same transaction that alters a table keeps the table locked for the [duration of the backfill](https://wework.github.io/data/2015/11/05/add-columns-with-default-values-to-large-tables-in-rails-postgres/).

<!-- typecheck:setup
import { Base, Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
declare class User extends Base {}
-->

```ts
export class AddSomeColumnToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addColumn("users", "some_column", "text");
    await User.updateAll({ some_column: "default_value" });
  }
}
```

Also, running a single query to update data can cause issues for large tables.

#### Good

There are three keys to backfilling safely: batching, throttling, and running it outside a transaction. Use the Trails console or a separate migration with `static { this.disableDdlTransactionBang(); }`.

<!-- typecheck:setup
import { Base, Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
declare class User extends Base {}
-->

```ts
export class BackfillSomeColumn extends Migration.get(8.1) {
  static {
    this.disableDdlTransactionBang();
  }

  async up(): Promise<void> {
    await User.unscoped().inBatches({ of: 10000 }, async (relation) => {
      await relation.where({ some_column: null }).updateAll({ some_column: "default_value" });
      await new Promise((resolve) => setTimeout(resolve, 10)); // throttle
    });
  }
}
```

Note: If backfilling with a method other than `updateAll`, use `User.resetColumnInformation()` to ensure the model has up-to-date column information.

## Postgres Checks

### Adding an index non-concurrently

Made safe by [`safeByDefault`](#safe-by-default).

#### Bad

In Postgres, adding an index non-concurrently blocks writes.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddSomeIndexToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addIndex("users", "some_column");
  }
}
```

#### Good

Add indexes concurrently.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddSomeIndexToUsers extends Migration.get(8.1) {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    await this.addIndex("users", "some_column", { algorithm: "concurrently" });
  }
}
```

If you forget `static { this.disableDdlTransactionBang(); }`, the migration will fail. Also, note that indexes on new tables (those created in the same migration) don't require this.

For partitioned tables:

1. Add an index to the parent table only
2. Add an index concurrently to each partition
3. Attach each partition index to the parent index

### Adding a reference

Made safe by [`safeByDefault`](#safe-by-default).

#### Bad

Trails adds an index non-concurrently to references by default, which blocks writes in Postgres.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddReferenceToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addReference("users", "city");
  }
}
```

#### Good

Make sure the index is added concurrently.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddReferenceToUsers extends Migration.get(8.1) {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    await this.addReference("users", "city", { index: { algorithm: "concurrently" } });
  }
}
```

### Adding a unique constraint

#### Bad

In Postgres, adding a unique constraint creates a unique index, which blocks reads and writes.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddUniqueConstraint extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addUniqueConstraint("users", "some_column");
  }
}
```

#### Good

Create a unique index concurrently, then use it for the constraint.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddUniqueConstraint extends Migration.get(8.1) {
  static {
    this.disableDdlTransactionBang();
  }

  async up(): Promise<void> {
    await this.addIndex("users", "some_column", { unique: true, algorithm: "concurrently" });
    await this.addUniqueConstraint("users", undefined, {
      usingIndex: "index_users_on_some_column",
    });
  }

  async down(): Promise<void> {
    await this.removeUniqueConstraint("users", "some_column");
  }
}
```

### Adding an exclusion constraint

#### Bad

In Postgres, adding an exclusion constraint blocks reads and writes while every row is checked.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddExclusionConstraint extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addExclusionConstraint("users", "number WITH =", { using: "gist" });
  }
}
```

#### Good

There is no known safe way to do this (exclusion constraints cannot be marked `NOT VALID`).

### Adding a json column

#### Bad

In Postgres, there's no equality operator for the `json` column type, which can cause errors for existing `SELECT DISTINCT` queries in your application.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddPropertiesToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addColumn("users", "properties", "json");
  }
}
```

#### Good

Use `jsonb` instead.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddPropertiesToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addColumn("users", "properties", "jsonb");
  }
}
```

### Adding a column with a volatile default value

#### Bad

Adding a column with a volatile default value to an existing table causes the entire table to be rewritten. During this time, reads and writes are blocked.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddSomeColumnToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addColumn("users", "some_column", "uuid", { default: "gen_random_uuid()" });
  }
}
```

#### Good

Instead, add the column without a default value, then change the default.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddSomeColumnToUsers extends Migration.get(8.1) {
  async up(): Promise<void> {
    await this.addColumn("users", "some_column", "uuid");
    await this.changeColumnDefault("users", "some_column", "gen_random_uuid()");
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "some_column");
  }
}
```

Then [backfill the data](#backfilling-data).

### Setting NOT NULL on an existing column

Made safe by [`safeByDefault`](#safe-by-default).

#### Bad

In Postgres, setting `NOT NULL` on an existing column blocks reads and writes while every row is checked.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class SetSomeColumnNotNull extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.changeColumnNull("users", "some_column", false);
  }
}
```

#### Good

Instead, add a check constraint.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class SetSomeColumnNotNull extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addCheckConstraint("users", "some_column IS NOT NULL", {
      name: "users_some_column_null",
      validate: false,
    });
  }
}
```

Then validate it in a separate migration. Once the check constraint is validated, you can safely set `NOT NULL` on the column and drop the check constraint.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class ValidateSomeColumnNotNull extends Migration.get(8.1) {
  async up(): Promise<void> {
    await this.validateCheckConstraint("users", { name: "users_some_column_null" });
    await this.changeColumnNull("users", "some_column", false);
    await this.removeCheckConstraint("users", undefined, { name: "users_some_column_null" });
  }

  async down(): Promise<void> {
    await this.addCheckConstraint("users", "some_column IS NOT NULL", {
      name: "users_some_column_null",
      validate: false,
    });
    await this.changeColumnNull("users", "some_column", true);
  }
}
```

### Renaming an enum value

#### Bad

Renaming an enum value that's in use will cause errors in your application.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class RenameDoneToCompleted extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.renameEnumValue("status", { from: "done", to: "completed" });
  }
}
```

#### Good

A safer approach is to:

1. Add a new enum value before or after the old value
2. Update application code to handle both values and write the new value
3. Backfill data from the old value to the new value

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddCompletedToStatus extends Migration.get(8.1) {
  async up(): Promise<void> {
    await this.addEnumValue("status", "completed", { after: "done" });
  }
}
```

Removing enum values is not supported in Postgres (without creating a new enum).

### Renaming a schema

#### Bad

Renaming a schema that's in use will cause errors in your application.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class RenameUsersToCustomers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.renameSchema("users", "customers");
  }
}
```

#### Good

A safer approach is to:

1. Create a new schema
2. Write to both schemas
3. Backfill data from the old schema to the new schema
4. Move reads from the old schema to the new schema
5. Stop writing to the old schema
6. Drop the old schema

## MySQL and MariaDB Checks

### Using the COPY algorithm

#### Bad

In MySQL and MariaDB, using the `COPY` algorithm blocks writes.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddSomeIndexToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addIndex("users", "some_column", { algorithm: "copy" });
  }
}
```

#### Good

Use the default algorithm.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddSomeIndexToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addIndex("users", "some_column");
  }
}
```

### Adding a column with an expression default value

#### Bad

In MySQL and MariaDB, adding a column with an expression default value to an existing table causes the entire table to be rewritten. During this time, writes are blocked.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddSomeColumnToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addColumn("users", "some_column", "datetime", { default: () => "(now())" });
  }
}
```

#### Good

Instead, add the column without a default value, then change the default.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddSomeColumnToUsers extends Migration.get(8.1) {
  async up(): Promise<void> {
    await this.addColumn("users", "some_column", "datetime");
    await this.changeColumnDefault("users", "some_column", () => "(now())");
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "some_column");
  }
}
```

Then [backfill the data](#backfilling-data).

## Best Practices

### Keeping non-unique indexes to three columns or less

#### Bad

Adding a non-unique index with more than three columns rarely improves performance.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddSomeIndexToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addIndex("users", ["a", "b", "c", "d"]);
  }
}
```

#### Good

Instead, start an index with columns that narrow down the results the most.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class AddSomeIndexToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.addIndex("users", ["d", "b"]);
  }
}
```

For Postgres, be sure to add them concurrently.

## Assuring safety

Wrap a step in `safetyAssured` once you are sure it is safe. The block must be `async`.

<!-- typecheck:setup
import { Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";
-->

```ts
export class MySafeMigration extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.removeColumn("users", "some_column");
    });
  }
}
```

`execute` and `changeTable` cannot be inspected, so they are always stopped until you wrap
them. Setting the `SAFETY_ASSURED=1` environment variable turns every check off for one run.

## Safe by default

On PostgreSQL the package can rewrite these operations to their safe form instead of
stopping them:

- adding and removing an index
- adding a reference or a foreign key
- adding a check constraint
- setting `NOT NULL` on an existing column

<!-- typecheck:setup
import { StrongMigrations } from "@blazetrails/strong-migrations";
-->

```ts
StrongMigrations.safeByDefault = true;
```

## Custom checks

<!-- typecheck:setup
import { StrongMigrations } from "@blazetrails/strong-migrations";
-->

```ts
StrongMigrations.addCheck(function (method, args) {
  if (method === "addIndex" && args[0] === "users") {
    this.stopBang("No more indexes on the users table");
  }
});
```

Use `function`, not an arrow function: `this` is the migration. The check can be `async`.
`removeColumn` always needs `safetyAssured`, so a custom check cannot see it.

## Turning checks on and off

<!-- typecheck:setup
import { StrongMigrations } from "@blazetrails/strong-migrations";
-->

```ts
StrongMigrations.enableCheck("removeIndex");
StrongMigrations.disableCheck("addIndex");
StrongMigrations.skipDatabase("catalog");
StrongMigrations.checkDown = true;
StrongMigrations.errorMessages.addColumnDefault = "Your custom instructions";
```

- `removeIndex` is the only check that is off at first. It stops an index being removed
  without `concurrently`.
- `skipDatabase` turns off everything except `alphabetizeSchema` for one database.
- `checkDown` also checks migrations that are being rolled back.
- The keys are in
  [`error-messages.ts`](https://github.com/blazetrailsdev/trails/blob/main/packages/strong-migrations/lib/error-messages.ts).

## Existing migrations

<!-- typecheck:setup
import { StrongMigrations } from "@blazetrails/strong-migrations";
-->

```ts
StrongMigrations.startAfter = 20260101000000;
```

Migrations up to and including this version are not checked. The generator fills in the
current time.

## Timeouts

A migration that waits for a lock makes every later query on that table wait behind it, so
set a short lock timeout and a long statement timeout.

<!-- typecheck:setup
import { StrongMigrations } from "@blazetrails/strong-migrations";
-->

```ts
import { hours, seconds } from "@blazetrails/activesupport";

StrongMigrations.lockTimeout = seconds(10);
StrongMigrations.statementTimeout = hours(1);
StrongMigrations.transactionTimeout = hours(2);
```

`transactionTimeout` needs PostgreSQL 17. With a pooler such as PgBouncer in transaction
mode, set the timeouts on the database user instead:

```sql
ALTER ROLE myuser SET lock_timeout = '10s';
ALTER ROLE myuser SET statement_timeout = '1h';
```

### Retries

<!-- typecheck:setup
import { StrongMigrations } from "@blazetrails/strong-migrations";
-->

```ts
StrongMigrations.lockTimeoutRetries = 3;
StrongMigrations.lockTimeoutRetryDelay = 10;
```

After a lock timeout outside a transaction, the statement is retried. Inside the
migration's own transaction (PostgreSQL only), the whole migration is. This is experimental
in the gem too.

### Invalid indexes

A lock timeout while an index is being added concurrently leaves an invalid index behind,
and running the migration again then fails. To remove it first:

<!-- typecheck:setup
import { StrongMigrations } from "@blazetrails/strong-migrations";
-->

```ts
StrongMigrations.removeInvalidIndexes = true;
```

## Target version

If production runs another database version than development, name it so that the right
checks run. It is ignored outside the development and test environments.

<!-- typecheck:setup
import { StrongMigrations } from "@blazetrails/strong-migrations";
-->

```ts
StrongMigrations.targetVersion = 16;
StrongMigrations.targetVersion = { primary: 16, catalog: 18 };
```

## Analyzing tables

<!-- typecheck:setup
import { StrongMigrations } from "@blazetrails/strong-migrations";
-->

```ts
StrongMigrations.autoAnalyze = true;
```

Runs `ANALYZE` on a table after an index is added to it.

## Column order in the schema file

<!-- typecheck:setup
import { StrongMigrations } from "@blazetrails/strong-migrations";
-->

```ts
StrongMigrations.alphabetizeSchema = true;
```

Dumps each table's columns in alphabetical order, so that the schema file does not change
with the order migrations ran in. To do it once, run
`bin/trails environment strong-migrations:alphabetize-columns db:schema:dump`.

## SQLite

The gem has no SQLite adapter, and neither does the port. Each migration prints
`Unsupported adapter: SQLite`, and only the checks that do not depend on the database run.
To turn everything off, including the warning:

<!-- typecheck:setup
import { StrongMigrations } from "@blazetrails/strong-migrations";
-->

```ts
StrongMigrations.skipDatabase("primary");
```
