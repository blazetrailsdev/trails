import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import {
  StrongMigrations,
  TestMigration,
  execute,
  isPostgresql,
  isSqlite,
  type MigrationClass,
} from "./test-helper.js";
import { AddCheckConstraint } from "./migrations/add-check-constraint.js";
import {
  AddColumnDefaultCallable,
  AddColumnDefaultCallableNow,
  AddColumnDefaultUUID,
  AddColumnJson,
} from "./migrations/add-column.js";
import { AddForeignKey } from "./migrations/add-foreign-key.js";
import { AddIndex, AddIndexAlgorithmCopy } from "./migrations/add-index.js";
import { AddReference } from "./migrations/add-reference.js";
import { AddUniqueConstraint } from "./migrations/add-unique-constraint.js";
import { RemoveColumn } from "./migrations/remove-column.js";
import { RemoveIndex } from "./migrations/remove-index.js";
import { codeSample, cutSample, runSample } from "./support/code-sample.js";
import { typeCheck } from "./support/type-check.js";

class ChangeCheckedColumn extends TestMigration {
  async change(): Promise<void> {
    await this.changeColumn("users", "name", "text");
  }
}

class RenameStatus extends TestMigration {
  async up(): Promise<void> {
    await this.renameEnumValue("sample_status", { from: "done", to: "completed" });
  }
}

class SetNameNotNull extends TestMigration {
  async change(): Promise<void> {
    await this.changeColumnNull("users", "name", false);
  }
}

class SetNameNotNullWithDefault extends TestMigration {
  async change(): Promise<void> {
    await this.changeColumnNull("users", "name", false, "Andy");
  }
}

interface Case {
  migration: MigrationClass;
  before?: string;
  after: string;
  runs: string[];
}

const NAME_CHECK = "ALTER TABLE users ADD CONSTRAINT sample_check CHECK";

const POSTGRESQL: Record<string, Case> = {
  addColumnDefault: {
    migration: AddColumnDefaultUUID,
    after: "ALTER TABLE users DROP COLUMN nice",
    runs: ["AddColumnDefaultUUID", "BackfillAddColumnDefaultUUID"],
  },
  addColumnDefaultCallable: {
    migration: AddColumnDefaultCallable,
    after: "ALTER TABLE users DROP COLUMN nice",
    runs: ["AddColumnDefaultCallable"],
  },
  addColumnJson: {
    migration: AddColumnJson,
    after: "ALTER TABLE users DROP COLUMN properties",
    runs: ["AddColumnJson"],
  },
  changeColumnConstraint: {
    migration: ChangeCheckedColumn,
    before: `${NAME_CHECK} (name <> 'x')`,
    after:
      "ALTER TABLE users DROP CONSTRAINT sample_check, ALTER COLUMN name TYPE character varying",
    runs: ["ChangeCheckedColumn", "ValidateChangeCheckedColumn"],
  },
  renameEnumValue: {
    migration: RenameStatus,
    before: "CREATE TYPE sample_status AS ENUM ('new', 'done')",
    after: "DROP TYPE sample_status",
    runs: ["RenameStatus"],
  },
  addReference: {
    migration: AddReference,
    after: "ALTER TABLE users DROP COLUMN device_id",
    runs: ["AddReference"],
  },
  addIndex: {
    migration: AddIndex,
    after: "DROP INDEX index_users_on_name",
    runs: ["AddIndex"],
  },
  removeIndex: {
    migration: RemoveIndex,
    before: "CREATE INDEX index_users_on_name ON users (name)",
    after: "DROP INDEX IF EXISTS index_users_on_name",
    runs: ["RemoveIndex"],
  },
  changeColumnNull: {
    migration: SetNameNotNullWithDefault,
    before: `${NAME_CHECK} (name IS NOT NULL)`,
    after: "ALTER TABLE users DROP CONSTRAINT sample_check",
    runs: ["BackfillSetNameNotNullWithDefault"],
  },
  changeColumnNullPostgresql: {
    migration: SetNameNotNull,
    after: "ALTER TABLE users ALTER COLUMN name DROP NOT NULL",
    runs: ["SetNameNotNull", "ValidateSetNameNotNull"],
  },
  addForeignKey: {
    migration: AddForeignKey,
    after: "ALTER TABLE users DROP CONSTRAINT fk_rails_c1e9b98e31",
    runs: ["AddForeignKey", "ValidateAddForeignKey"],
  },
  addCheckConstraint: {
    migration: AddCheckConstraint,
    after: "ALTER TABLE users DROP CONSTRAINT chk_rails_1bda34040d",
    runs: ["AddCheckConstraint", "ValidateAddCheckConstraint"],
  },
  addUniqueConstraint: {
    migration: AddUniqueConstraint,
    after: "ALTER TABLE users DROP CONSTRAINT uniq_rails_7391750c54",
    runs: ["AddUniqueConstraint"],
  },
};

const MYSQL: Record<string, Case> = {
  addColumnDefaultCallable: {
    migration: AddColumnDefaultCallableNow,
    after: "ALTER TABLE users DROP COLUMN nice",
    runs: ["AddColumnDefaultCallableNow"],
  },
  addForeignKeyMysql: {
    migration: AddForeignKey,
    after: "ALTER TABLE users DROP FOREIGN KEY fk_rails_c1e9b98e31",
    runs: ["AddForeignKey"],
  },
  copyAlgorithm: {
    migration: AddIndexAlgorithmCopy,
    after: "DROP INDEX index_users_on_name ON users",
    runs: ["AddIndexAlgorithmCopy"],
  },
};

const CASES: Record<string, Case> = {
  removeColumn: {
    migration: RemoveColumn,
    after: `ALTER TABLE users ADD COLUMN name ${isPostgresql() ? "character varying" : "varchar(255)"}`,
    runs: ["RemoveColumn"],
  },
  ...(isPostgresql() ? POSTGRESQL : MYSQL),
};

const DEFAULTS: Record<string, string> = {
  AddColumnDefaultCallable: "clock_timestamp()",
  AddColumnDefaultCallableNow: "(now())",
};

function lockOptionSample(options: Record<string, unknown>): string {
  const checker = new StrongMigrations.Checker(new AddIndex());
  const command = checker.commandStr("addIndex", ["users", "name", options]);
  return cutSample(
    format(StrongMigrations.errorMessages.lockOption, {
      ":lockType": "shared",
      ":lockBlocks": "writes",
      ":migrationName": "AddIndex",
      ":migrationSuffix": checker.migrationSuffix(),
      ":command": command,
    }),
  );
}

describe.skipIf(isSqlite())("printed code samples", () => {
  const samples: Record<string, string> = {};
  const partialInserts = Base.partialInserts;

  beforeAll(async () => {
    Base.partialInserts = false;
    StrongMigrations.enableCheck("removeIndex");
    for (const [key, { migration, before, after }] of Object.entries(CASES)) {
      if (before) await execute(before);
      const sample = await codeSample(migration, key);
      samples[key] = sample.replace('"..."', JSON.stringify(DEFAULTS[migration.name]));
      if (before) await execute(after);
    }
  });

  afterAll(() => {
    StrongMigrations.disableCheck("removeIndex");
    Base.partialInserts = partialInserts;
  });

  it("type-check", () => {
    const valid = lockOptionSample({ unique: true });
    const invalid = lockOptionSample({ uniqe: true });
    const missing = samples.removeColumn.replace("this.removeColumn(", "this.removeColum(");
    const output = typeCheck({ ...samples, lockOption: valid, invalid, missing });
    const lines = output.split("\n").filter((line) => /^\S/.test(line));
    expect(lines).toEqual([
      expect.stringMatching(/^invalid\.ts.*'uniqe'/),
      expect.stringMatching(/^missing\.ts.*'removeColum'/),
    ]);
  });

  it("cover every message that prints a migration", () => {
    const keys = Object.entries(StrongMigrations.errorMessages)
      .filter(([, message]) => message.includes("export class"))
      .map(([key]) => key);
    const covered = ["removeColumn", "lockOption", ...Object.keys({ ...POSTGRESQL, ...MYSQL })];
    expect([...new Set(covered)].sort()).toEqual(keys.sort());
  });

  it.for(Object.keys(CASES))("%s runs with every check on", async (key) => {
    const { before = "SELECT 1", after, runs } = CASES[key];
    await execute(before);
    try {
      expect(await runSample(samples[key])).toEqual(runs);
    } finally {
      await execute(after);
    }
  });

  it("a sample a check stops fails", async () => {
    const unsafe = samples.removeColumn.replace(
      /await this\.safetyAssured\(async \(\) => \{ (.*) \}\);/,
      "$1",
    );
    expect(unsafe).not.toBe(samples.removeColumn);
    await expect(runSample(unsafe)).rejects.toThrow(StrongMigrations.UnsafeMigration);
  });
});
