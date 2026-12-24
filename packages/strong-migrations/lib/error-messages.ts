import { StrongMigrations } from "./strong-migrations.js";

StrongMigrations.errorMessages = {
  addColumnDefault: `Adding a column with a %{defaultType} default blocks %{rewriteBlocks} while the entire table is rewritten.
Instead, add the column without a default value, then change the default.

export class %{migrationName} extends Migration%{migrationSuffix} {
  async up(): Promise<void> {
    %{addCommand}
    %{changeCommand}
  }

  async down(): Promise<void> {
    %{removeCommand}
  }
}

Then backfill the existing rows in the Trails console or a separate migration with disableDdlTransactionBang.

export class Backfill%{migrationName} extends Migration%{migrationSuffix} {
  static {
    this.disableDdlTransactionBang();
  }

  async up(): Promise<void> {
    %{code}
  }
}`,

  addColumnDefaultCallable: `Strong Migrations does not support inspecting callable default values.

If the default value is %{defaultType}, add the column without a default value, then change the default.

export class %{migrationName} extends Migration%{migrationSuffix} {
  async up(): Promise<void> {
    %{addCommand}
    %{changeCommand}
  }

  async down(): Promise<void> {
    %{removeCommand}
  }
}

Then backfill the existing rows in the Trails console or a separate migration with disableDdlTransactionBang.

Otherwise, wrap this step in a safetyAssured(async () => { ... }) block.`,

  addColumnJson: `There's no equality operator for the json column type, which can cause errors for
existing SELECT DISTINCT queries in your application. Use jsonb instead.

export class %{migrationName} extends Migration%{migrationSuffix} {
  async change(): Promise<void> {
    %{command}
  }
}`,

  addColumnGeneratedStored: `Adding a stored generated column blocks %{rewriteBlocks} while the entire table is rewritten.`,

  addColumnAutoIncrementing: `Adding an auto-incrementing column blocks %{rewriteBlocks} while the entire table is rewritten.`,

  changeColumn: `Changing the type of an existing column blocks %{rewriteBlocks}
while the entire table is rewritten. A safer approach is to:

1. Create a new column
2. Write to both columns
3. Backfill data from the old column to the new column
4. Move reads from the old column to the new column
5. Stop writing to the old column
6. Drop the old column`,

  changeColumnWithNotNull: `Changing the type is safe, but setting NOT NULL is not.`,

  changeColumnConstraint: `Changing the type of a column that has check constraints blocks reads and writes
while every row is checked. Drop the check constraints on the column before
changing the type and add them back afterwards.

export class %{migrationName} extends Migration%{migrationSuffix} {
  async change(): Promise<void> {
    %{changeColumnCode}
  }
}

export class Validate%{migrationName} extends Migration%{migrationSuffix} {
  async change(): Promise<void> {
    %{validateConstraintCode}
  }
}`,

  removeColumn: `Active Record caches attributes, which causes problems
when removing columns. Be sure to ignore the column%{columnSuffix}:

export class %{model} extends %{baseModel} {
  %{code}
}

Deploy the code, then wrap this step in a safetyAssured(async () => { ... }) block.

export class %{migrationName} extends Migration%{migrationSuffix} {
  async change(): Promise<void> {
    await this.safetyAssured(async () => { %{command} });
  }
}`,

  renameColumn: `Renaming a column that's in use will cause errors
in your application. A safer approach is to:

1. Create a new column
2. Write to both columns
3. Backfill data from the old column to the new column
4. Move reads from the old column to the new column
5. Stop writing to the old column
6. Drop the old column`,

  renameEnumValue: `Renaming an enum value that's in use will cause errors
in your application. A safer approach is to:

1. Add a new enum value before or after the old value
2. Update application code to handle both values and write the new value
3. Backfill data from the old value to the new value

export class %{migrationName} extends Migration%{migrationSuffix} {
  async up(): Promise<void> {
    %{command}
  }
}`,

  renameSchema: `Renaming a schema that's in use will cause errors
in your application. A safer approach is to:

1. Create a new schema
2. Write to both schemas
3. Backfill data from the old schema to the new schema
4. Move reads from the old schema to the new schema
5. Stop writing to the old schema
6. Drop the old schema`,

  renameTable: `Renaming a table that's in use will cause errors
in your application. A safer approach is to:

1. Create a new table. Don't forget to recreate indexes from the old table
2. Write to both tables
3. Backfill data from the old table to the new table
4. Move reads from the old table to the new table
5. Stop writing to the old table
6. Drop the old table`,

  addReference: `%{headline} Instead, use:

export class %{migrationName} extends Migration%{migrationSuffix} {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    %{command}
  }
}`,

  addIndex: `Adding an index non-concurrently blocks writes. Instead, use:

export class %{migrationName} extends Migration%{migrationSuffix} {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    %{command}
  }
}`,

  addIndexPartitioned: `Adding an index non-concurrently blocks writes. Instead:

1. Add an index to the parent table only
2. Add an index concurrently to each partition
3. Attach each partition index to the parent index`,

  removeIndex: `Removing an index non-concurrently blocks writes. Instead, use:

export class %{migrationName} extends Migration%{migrationSuffix} {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    %{command}
  }
}`,

  addIndexColumns: `Adding a non-unique index with more than three columns rarely improves performance.
Instead, start an index with columns that narrow down the results the most.`,

  changeTable: `Strong Migrations does not support inspecting what happens inside a
changeTable block, so cannot help you here. Please make really sure that what
you're doing is safe before proceeding, then wrap it in a safetyAssured(async () => { ... }) block.`,

  createTable: `The force option will destroy existing tables.
If this is intended, drop the existing table first.
In any case, remove the force option.`,

  execute: `Strong Migrations does not support inspecting what happens inside an
execute call, so cannot help you here. Please make really sure that what
you're doing is safe before proceeding, then wrap it in a safetyAssured(async () => { ... }) block.`,

  changeColumnDefault: `Partial writes are enabled, which can cause incorrect values
to be inserted when changing the default value of a column.
Disable partial writes in config/application.ts:

this.config.activeRecord.%{config} = false;`,

  changeColumnNull: `Passing a default value to changeColumnNull runs a single UPDATE query,
which can cause downtime. Instead, backfill the existing rows in the
Trails console or a separate migration with disableDdlTransactionBang.

export class Backfill%{migrationName} extends Migration%{migrationSuffix} {
  static {
    this.disableDdlTransactionBang();
  }

  async up(): Promise<void> {
    %{code}
  }
}`,

  changeColumnNullPostgresql: `Setting NOT NULL on an existing column blocks reads and writes while every row is checked.
Instead, add a check constraint and validate it in a separate migration.

export class %{migrationName} extends Migration%{migrationSuffix} {
  async change(): Promise<void> {
    %{addConstraintCode}
  }
}

export class Validate%{migrationName} extends Migration%{migrationSuffix} {
  %{validateConstraintCode}
}`,

  changeColumnNullMysql: `Setting NOT NULL on an existing column is not safe without strict mode enabled.`,

  addForeignKey: `Adding a foreign key blocks writes on both tables. Instead,
add the foreign key without validating existing rows,
then validate them in a separate migration.

export class %{migrationName} extends Migration%{migrationSuffix} {
  async change(): Promise<void> {
    %{addForeignKeyCode}
  }
}

export class Validate%{migrationName} extends Migration%{migrationSuffix} {
  async change(): Promise<void> {
    %{validateForeignKeyCode}
  }
}`,

  addForeignKeyMysql: `Adding a foreign key blocks writes on both tables. If you are 100% sure
all rows are valid and migrations do not use a connection pooler,
you can add the foreign key without validating existing rows.

export class %{migrationName} extends Migration%{migrationSuffix} {
  async up(): Promise<void> {
    await this.safetyAssured(async () => {
      try {
        await this.execute("SET SESSION foreign_key_checks = 0");
        %{addForeignKeyCode}
      } finally {
        await this.execute("SET SESSION foreign_key_checks = 1");
      }
    });
  }

  async down(): Promise<void> {
    %{removeForeignKeyCode}
  }
}`,

  validateForeignKey: `Validating a foreign key while writes are blocked is dangerous.
Use disableDdlTransactionBang or a separate migration.`,

  addCheckConstraint: `Adding a check constraint blocks reads and writes while every row is checked.
Instead, add the check constraint without validating existing rows,
then validate them in a separate migration.

export class %{migrationName} extends Migration%{migrationSuffix} {
  async change(): Promise<void> {
    %{addCheckConstraintCode}
  }
}

export class Validate%{migrationName} extends Migration%{migrationSuffix} {
  async change(): Promise<void> {
    %{validateCheckConstraintCode}
  }
}`,

  addCheckConstraintMysql: `Adding a check constraint to an existing table is not safe with your database engine.`,

  validateCheckConstraint: `Validating a check constraint while writes are blocked is dangerous.
Use disableDdlTransactionBang or a separate migration.`,

  changeCheckConstraint: `Enforcing a check constraint blocks reads and writes while every row is checked.
Instead, recreate the check constraint without validating existing rows,
then validate them in a separate migration.`,

  changeForeignKey: `Enforcing a foreign key blocks reads and writes while every row is checked.
Instead, recreate the foreign key without validating existing rows,
then validate them in a separate migration.`,

  addExclusionConstraint: `Adding an exclusion constraint blocks reads and writes while every row is checked.`,

  addUniqueConstraint: `Adding a unique constraint creates a unique index, which blocks reads and writes.
Instead, create a unique index concurrently, then use it for the constraint.

export class %{migrationName} extends Migration%{migrationSuffix} {
  static {
    this.disableDdlTransactionBang();
  }

  async up(): Promise<void> {
    %{indexCommand}
    %{constraintCommand}
  }

  async down(): Promise<void> {
    %{removeCommand}
  }
}`,

  copyAlgorithm: `Using the COPY algorithm blocks writes. Instead, use:

export class %{migrationName} extends Migration%{migrationSuffix} {
  async change(): Promise<void> {
    %{command}
  }
}`,

  lockOption: `Using %{lockType} locking blocks %{lockBlocks}. Instead, use:

export class %{migrationName} extends Migration%{migrationSuffix} {
  async change(): Promise<void> {
    %{command}
  }
}`,
};

StrongMigrations.enabledChecks = Object.fromEntries(
  Object.keys(StrongMigrations.errorMessages)
    .filter((k) => k !== "removeIndex")
    .map((k) => [k, {}]),
);
