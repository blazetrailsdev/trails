import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { ArgumentError } from "@blazetrails/activemodel";
import {
  assertEmpty,
  assertNoChanges,
  assertNothingRaised,
  assertRaises,
} from "@blazetrails/activesupport/testing/assertions";
import { StatementInvalid } from "../../../lib/errors.js";
import type { ReferentialAction } from "../../../lib/connection-adapters/abstract/schema-definitions.js";
import { fixtures } from "../../support/use-fixtures.js";
import { newSqlitePool } from "../../support/pooled-sqlite-adapter.js";
import {
  ambientConnection,
  withCompositeRocketTables,
  withRocketTables,
} from "../../support/rocket-tables.js";
import { adapterType } from "../../support/test-adapter.js";
import { currentAdapter } from "../../support/adapter-helper.js";
import { adapterSupports, describeIfSupports, itIfSupports } from "../../support/supports.js";
import type { AbstractAdapter } from "../../../lib/connection-adapters/abstract-adapter.js";
import type { PostgreSQLAdapter } from "../../../lib/connection-adapters/postgresql-adapter.js";
import { dumpTableSchema } from "../../support/schema-dumping-helper.js";
import { Base } from "../../../lib/base.js";
import type { CollectionProxy } from "../../../lib/associations/collection-proxy.js";
import { Migration } from "../../../lib/migration.js";
import { SchemaDumper } from "../../../lib/schema-dumper.js";

const unlessSqlite3Adapter = adapterType !== "sqlite";

function validating(conn: AbstractAdapter): PostgreSQLAdapter {
  return conn as PostgreSQLAdapter;
}

class SilentMigration extends Migration.Current {
  write(): void {}
}

class CreateCitiesAndHousesMigration extends SilentMigration {
  async change(): Promise<void> {
    await this.createTable("cities", () => {});

    await this.createTable("houses", (t) => {
      t.references("city");
    });
    await this.addForeignKey("houses", "cities", { column: "city_id" });

    await this.removeForeignKey("houses", "cities");
    await this.addForeignKey("houses", "cities", { column: "city_id", onDelete: "cascade" });
  }
}

class CreateSchoolsAndClassesMigration extends SilentMigration {
  async change(): Promise<void> {
    // eslint-disable-next-line blazetrails/require-table-teardown
    await this.createTable("schools");

    // eslint-disable-next-line blazetrails/require-table-teardown
    await this.createTable("classes", (t) => {
      t.references("school");
    });
    await this.addForeignKey("classes", "schools", { validate: true });
  }
}

class Rocket extends Base {
  declare name: string;
  declare astronauts: CollectionProxy<Astronaut>;

  static {
    this.hasMany("astronauts");
  }
}

class Astronaut extends Base {
  static {
    this.belongsTo("rocket");
  }
}

constSet(TopLevel, "Rocket", Rocket);
DescendantsTracker.registerSubclass(Base, Rocket);
constSet(TopLevel, "Astronaut", Astronaut);
DescendantsTracker.registerSubclass(Base, Astronaut);

class CreateRocketsMigration extends SilentMigration {
  async change(): Promise<void> {
    await this.createTable("rockets", (t) => {
      t.string("name");
    });

    await this.createTable("astronauts", (t) => {
      t.string("name");
      t.references("rocket", { foreignKey: true });
    });
  }
}

describeIfSupports("foreign_keys", "Migration", () => {
  describe("ForeignKeyInCreateTest", () => {
    fixtures([]);

    it("foreign keys", async () => {
      const conn = await ambientConnection();
      const foreignKeys = await conn.foreignKeys("fk_test_has_fk");
      expect(foreignKeys.length).toBe(1);

      const fk = foreignKeys[0];
      expect(fk.fromTable).toBe("fk_test_has_fk");
      expect(fk.toTable).toBe("fk_test_has_pk");
      expect(fk.column).toBe("fk_id");
      expect(fk.primaryKey).toBe("pk_id");
      // eslint-disable-next-line blazetrails/no-conditional-in-test
      if (unlessSqlite3Adapter) expect(fk.name).toBe("fk_name");
    });
  });

  describe("ForeignKeyTest", () => {
    const { self } = fixtures([], { useTransactionalTests: false });

    it("foreign keys", async () => {
      const conn = await ambientConnection();
      const foreignKeys = await conn.foreignKeys("fk_test_has_fk");
      expect(foreignKeys.length).toBe(1);

      const fk = foreignKeys[0];
      expect(fk.fromTable).toBe("fk_test_has_fk");
      expect(fk.toTable).toBe("fk_test_has_pk");
      expect(fk.column).toBe("fk_id");
      expect(fk.primaryKey).toBe("pk_id");
      // eslint-disable-next-line blazetrails/no-conditional-in-test
      if (unlessSqlite3Adapter) expect(fk.name).toBe("fk_name");
    });

    it("add foreign key inferes column", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets");

        const foreignKeys = await conn.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(1);

        const fk = foreignKeys[0];
        expect(fk.fromTable).toBe("astronauts");
        expect(fk.toTable).toBe("rockets");
        expect(fk.column).toBe("rocket_id");
        expect(fk.primaryKey).toBe("id");
        if (unlessSqlite3Adapter) expect(fk.name).toBe("fk_rails_78146ddd2e");
      });
    });

    it("add foreign key with column", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", { column: "rocket_id" });

        const foreignKeys = await conn.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(1);

        const fk = foreignKeys[0];
        expect(fk.fromTable).toBe("astronauts");
        expect(fk.toTable).toBe("rockets");
        expect(fk.column).toBe("rocket_id");
        expect(fk.primaryKey).toBe("id");
        if (unlessSqlite3Adapter) expect(fk.name).toBe("fk_rails_78146ddd2e");
      });
    });

    it("add foreign key with if not exists to already referenced table", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets");
        await conn.addForeignKey("astronauts", "rockets", {
          column: "favorite_rocket_id",
          ifNotExists: true,
        });

        const foreignKeys = await conn.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(2);
        expect(foreignKeys.every((fk) => fk.toTable === "rockets")).toBeTruthy();
        expect(foreignKeys.map((fk) => fk.column).sort()).toEqual([
          "favorite_rocket_id",
          "rocket_id",
        ]);
      });
    });

    it("add foreign key with if not exists considers primary key option", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addColumn("rockets", "id_for_type_change", "bigint");

        await conn.addIndex("rockets", "id_for_type_change", { unique: true });

        await conn.addForeignKey("astronauts", "rockets");
        await conn.addForeignKey("astronauts", "rockets", {
          primaryKey: "id_for_type_change",
          name: "custom_pk",
          ifNotExists: true,
        });

        const foreignKeys = await conn.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(2);
        expect(foreignKeys.every((fk) => fk.toTable === "rockets")).toBeTruthy();
        expect(foreignKeys.map((fk) => fk.primaryKey).sort()).toEqual(["id", "id_for_type_change"]);
      });
    });

    it("remove foreign key with multiple keys between tables", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addColumn("astronauts", "backup_rocket_id", "bigint");

        await conn.addForeignKey("astronauts", "rockets", { column: "rocket_id" });
        await conn.addForeignKey("astronauts", "rockets", { column: "backup_rocket_id" });

        await conn.removeForeignKey("astronauts", "rockets");

        const foreignKeys = await conn.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(1);
        expect(foreignKeys[0].column).toBe("backup_rocket_id");

        await conn.removeForeignKey("astronauts", "rockets", { column: "backup_rocket_id" });
        expect(await conn.foreignKeys("astronauts")).toHaveLength(0);
      });
    });

    it("add foreign key with non standard primary key", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.createTable("space_shuttles", { id: false, force: true }, (t) => {
          t.bigint("pk", { primaryKey: true });
        });

        try {
          await conn.addForeignKey("astronauts", "space_shuttles", {
            column: "rocket_id",
            primaryKey: "pk",
            name: "custom_pk",
          });

          const foreignKeys = await conn.foreignKeys("astronauts");
          expect(foreignKeys.length).toBe(1);

          const fk = foreignKeys[0];
          expect(fk.fromTable).toBe("astronauts");
          expect(fk.toTable).toBe("space_shuttles");
          expect(fk.primaryKey).toBe("pk");
        } finally {
          await conn.removeForeignKey("astronauts", undefined, {
            name: "custom_pk",
            toTable: "space_shuttles",
          });
          await conn.dropTable("space_shuttles");
        }
      });
    });

    it("add on delete restrict foreign key", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          onDelete: "restrict",
        });

        const foreignKeys = await conn.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(1);

        const fk = foreignKeys[0];
        if (adapterType === "mysql") {
          expect(fk.onDelete).toBeUndefined();
        } else {
          expect(fk.onDelete).toBe("restrict");
        }
      });
    });

    it("add on delete cascade foreign key", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          onDelete: "cascade",
        });

        const foreignKeys = await conn.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(1);
        expect(foreignKeys[0].onDelete).toBe("cascade");
      });
    });

    it("add on delete nullify foreign key", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          onDelete: "nullify",
        });

        const foreignKeys = await conn.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(1);
        expect(foreignKeys[0].onDelete).toBe("nullify");
      });
    });

    it("on update and on delete raises with invalid values", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await expect(
          conn.addForeignKey("astronauts", "rockets", {
            column: "rocket_id",
            onDelete: "invalid" as unknown as ReferentialAction,
          }),
        ).rejects.toThrow(ArgumentError);

        await expect(
          conn.addForeignKey("astronauts", "rockets", {
            column: "rocket_id",
            onUpdate: "invalid" as unknown as ReferentialAction,
          }),
        ).rejects.toThrow(ArgumentError);
      });
    });

    it("add foreign key with on update", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          onUpdate: "nullify",
        });

        const foreignKeys = await conn.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(1);
        expect(foreignKeys[0].onUpdate).toBe("nullify");
      });
    });

    it("add foreign key with non existent from table raises", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        const e = await assertRaises([StatementInvalid], {}, () =>
          conn.addForeignKey("missions", "rockets"),
        );
        expect(e.message).toMatch(/missions/);
      });
    });

    it("add foreign key with non existent to table raises", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        const e = await assertRaises([StatementInvalid], {}, () =>
          conn.addForeignKey("missions", "rockets"),
        );
        expect(e.message).toMatch(/missions/);
      });
    });

    it("foreign key exists", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets");

        expect(await conn.foreignKeyExists("astronauts", "rockets")).toBeTruthy();
        expect(await conn.foreignKeyExists("astronauts", "stars")).toBeFalsy();
      });
    });

    it("foreign key exists referencing table having keyword as name", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.createTable("user", { force: true });
        await conn.addColumn("rockets", "user_id", "bigint");
        try {
          await conn.addForeignKey("rockets", "user");
          expect(await conn.foreignKeyExists("rockets", "user")).toBeTruthy();
        } finally {
          await conn.removeForeignKey("rockets", "user");
          await conn.dropTable("user");
        }
      });
    });

    it("foreign key exists by column", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", { column: "rocket_id" });

        expect(
          await conn.foreignKeyExists("astronauts", undefined, { column: "rocket_id" }),
        ).toBeTruthy();
        expect(
          await conn.foreignKeyExists("astronauts", undefined, { column: "star_id" }),
        ).toBeFalsy();
      });
    });

    it.skipIf(adapterType === "sqlite")("foreign key exists by name", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          name: "fancy_named_fk",
        });

        expect(
          await conn.foreignKeyExists("astronauts", undefined, { name: "fancy_named_fk" }),
        ).toBeTruthy();
        expect(
          await conn.foreignKeyExists("astronauts", undefined, { name: "other_fancy_named_fk" }),
        ).toBeFalsy();
      });
    });

    it("foreign key exists in change table", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.changeTable("astronauts", {}, async (t) => {
          await t.foreignKey("rockets", { column: "rocket_id", name: "fancy_named_fk" });

          expect(await t.foreignKeyExists(undefined, { column: "rocket_id" })).toBeTruthy();
          expect(await t.foreignKeyExists(undefined, { column: "star_id" })).toBeFalsy();

          if (unlessSqlite3Adapter) {
            expect(await t.foreignKeyExists(undefined, { name: "fancy_named_fk" })).toBeTruthy();
            expect(
              await t.foreignKeyExists(undefined, { name: "other_fancy_named_fk" }),
            ).toBeFalsy();
          }
        });
      });
    });

    itIfSupports("sql_standard_drop_constraint", "remove constraint", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          name: "fancy_named_fk",
        });

        expect((await conn.foreignKeys("astronauts")).length).toBe(1);
        await conn.removeConstraint("astronauts", "fancy_named_fk");
        expect(await conn.foreignKeys("astronauts")).toEqual([]);
      });
    });

    it("remove foreign key inferes column", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets");

        expect((await conn.foreignKeys("astronauts")).length).toBe(1);
        await conn.removeForeignKey("astronauts", "rockets");
        expect(await conn.foreignKeys("astronauts")).toEqual([]);
      });
    });

    it("remove foreign key by column", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", { column: "rocket_id" });

        expect((await conn.foreignKeys("astronauts")).length).toBe(1);
        await conn.removeForeignKey("astronauts", undefined, { column: "rocket_id" });
        expect(await conn.foreignKeys("astronauts")).toEqual([]);
      });
    });

    it("remove foreign key by symbol column", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", { column: "rocket_id" });

        expect((await conn.foreignKeys("astronauts")).length).toBe(1);
        await conn.removeForeignKey("astronauts", undefined, { column: "rocket_id" });
        expect(await conn.foreignKeys("astronauts")).toEqual([]);
      });
    });

    it.skipIf(adapterType === "sqlite")("remove foreign key by name", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          name: "fancy_named_fk",
        });

        expect((await conn.foreignKeys("astronauts")).length).toBe(1);
        await conn.removeForeignKey("astronauts", undefined, { name: "fancy_named_fk" });
        expect(await conn.foreignKeys("astronauts")).toEqual([]);
      });
    });

    it("remove foreign non existing foreign key raises", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        const e = await assertRaises([ArgumentError], {}, () =>
          conn.removeForeignKey("astronauts", "rockets"),
        );
        expect(e.message).toBe("Table 'astronauts' has no foreign key for rockets");
      });
    });

    it("remove foreign key by the select one on the same table", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets");
        await conn.addReference("astronauts", "myrocket", {
          foreignKey: { toTable: "rockets" },
        });

        expect((await conn.foreignKeys("astronauts")).length).toBe(2);

        await conn.removeForeignKey("astronauts", "rockets", { column: "myrocket_id" });

        const remaining = await conn.foreignKeys("astronauts");
        expect(remaining.map((fk) => [fk.fromTable, fk.toTable, fk.column])).toEqual([
          ["astronauts", "rockets", "rocket_id"],
        ]);
      });
    });

    it("remove foreign key with restrict action", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", { onDelete: "restrict" });
        expect((await conn.foreignKeys("astronauts")).length).toBe(1);
        await conn.removeForeignKey("astronauts", "rockets", { onDelete: "restrict" });
        assertEmpty(await conn.foreignKeys("astronauts"));
      });
    });

    itIfSupports("validate_constraints", "add invalid foreign key", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          validate: false,
        });

        const foreignKeys = await conn.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(1);

        const fk = foreignKeys[0];
        expect(fk.isValidated).toBeFalsy();
      });
    });

    itIfSupports("validate_constraints", "validate foreign key infers column", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", { validate: false });
        expect((await conn.foreignKeys("astronauts"))[0].isValidated).toBeFalsy();

        await validating(conn).validateForeignKey("astronauts", "rockets");
        expect((await conn.foreignKeys("astronauts"))[0].isValidated).toBeTruthy();
      });
    });

    itIfSupports("validate_constraints", "validate foreign key by column", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          validate: false,
        });
        expect((await conn.foreignKeys("astronauts"))[0].isValidated).toBeFalsy();

        await validating(conn).validateForeignKey("astronauts", undefined, {
          column: "rocket_id",
        });
        expect((await conn.foreignKeys("astronauts"))[0].isValidated).toBeTruthy();
      });
    });

    itIfSupports("validate_constraints", "validate foreign key by symbol column", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          validate: false,
        });
        expect((await conn.foreignKeys("astronauts"))[0].isValidated).toBeFalsy();

        await validating(conn).validateForeignKey("astronauts", undefined, {
          column: "rocket_id",
        });
        expect((await conn.foreignKeys("astronauts"))[0].isValidated).toBeTruthy();
      });
    });

    itIfSupports("validate_constraints", "validate foreign key by name", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          name: "fancy_named_fk",
          validate: false,
        });
        expect((await conn.foreignKeys("astronauts"))[0].isValidated).toBeFalsy();

        await validating(conn).validateForeignKey("astronauts", undefined, {
          name: "fancy_named_fk",
        });
        expect((await conn.foreignKeys("astronauts"))[0].isValidated).toBeTruthy();
      });
    });

    itIfSupports(
      "validate_constraints",
      "validate foreign non existing foreign key raises",
      async () => {
        const conn = await ambientConnection();
        await withRocketTables(conn, async () => {
          await expect(
            validating(conn).validateForeignKey("astronauts", "rockets"),
          ).rejects.toThrow(ArgumentError);
        });
      },
    );

    itIfSupports("validate_constraints", "validate constraint by name", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          name: "fancy_named_fk",
          validate: false,
        });

        await validating(conn).validateConstraint("astronauts", "fancy_named_fk");
        expect((await conn.foreignKeys("astronauts"))[0].isValidated).toBeTruthy();
      });
    });

    itIfSupports("validate_constraints", "schema dumping with validate false", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          validate: false,
        });

        const output = await dumpTableSchema("astronauts");

        expect(output).toMatch(
          /\s+await ctx\.addForeignKey\("astronauts", "rockets", \{ validate: false \}\);$/m,
        );
      });
    });

    itIfSupports("validate_constraints", "schema dumping with validate true", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          validate: true,
        });

        const output = await dumpTableSchema("astronauts");

        expect(output).toMatch(/\s+await ctx\.addForeignKey\("astronauts", "rockets"\);$/m);
      });
    });

    it.skipIf(adapterSupports("validate_constraints"))("add invalid foreign key", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          validate: false,
        });

        const foreignKeys = await conn.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(1);

        const fk = foreignKeys[0];
        expect(fk.isValidated).toBeTruthy();
      });
    });

    it("remove foreign key with if exists not set", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets");
        expect((await conn.foreignKeys("astronauts")).length).toBe(1);

        await conn.removeForeignKey("astronauts", "rockets");
        expect(await conn.foreignKeys("astronauts")).toEqual([]);

        const error = await assertRaises([StandardError], {}, () =>
          conn.removeForeignKey("astronauts", "rockets"),
        );

        expect(error.message).toBe("Table 'astronauts' has no foreign key for rockets");
      });
    });

    it("remove foreign key with if exists set", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets");
        expect((await conn.foreignKeys("astronauts")).length).toBe(1);

        await conn.removeForeignKey("astronauts", "rockets", { ifExists: true });
        expect(await conn.foreignKeys("astronauts")).toEqual([]);

        await assertNothingRaised(() =>
          conn.removeForeignKey("astronauts", "rockets", { ifExists: true }),
        );
      });
    });

    it("remove foreign key if exists and custom column", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addColumn("astronauts", "myrocket_id", "bigint");
        await conn.addForeignKey("astronauts", "rockets");
        expect((await conn.foreignKeys("astronauts")).length).toBe(1);

        await conn.removeForeignKey("astronauts", "rockets", {
          column: "myrocket_id",
          ifExists: true,
        });
        expect((await conn.foreignKeys("astronauts")).length).toBe(1);
      });
    });

    it("does not create foreign keys when bypassed by config", async () => {
      const pool = newSqlitePool(":memory:", { foreignKeys: false });
      const connection = await pool.checkout();

      try {
        await connection.createTable("rockets", { force: true }, (t) => {
          t.string("name");
        });

        await connection.createTable("astronauts", { force: true }, (t) => {
          t.string("name");
          t.references("rocket");
        });

        await connection.addForeignKey("astronauts", "rockets");

        const foreignKeys = await connection.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(0);
      } finally {
        await pool.disconnect();
      }
    });

    it("add foreign key with if not exists not set", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets");
        expect((await conn.foreignKeys("astronauts")).length).toBe(1);

        if (adapterType === "sqlite") {
          await assertNothingRaised(() => conn.addForeignKey("astronauts", "rockets"));
          return;
        }

        const error = await assertRaises([StandardError], {}, () =>
          conn.addForeignKey("astronauts", "rockets"),
        );
        const message = error.message;

        if (adapterType === "mysql") {
          const mysqlConn = conn as unknown as {
            isMariadb?: () => boolean;
            databaseVersion: unknown;
          };
          if ((await mysqlConn.isMariadb?.()) === true) {
            expect(message).toMatch(/Duplicate key on write or update/);
          } else if (String(await mysqlConn.databaseVersion) < "8.0") {
            expect(message).toMatch(/Can't write; duplicate key in table/);
          } else {
            expect(message).toMatch(/Duplicate foreign key constraint name/);
          }
        } else {
          expect(message).toMatch(/for relation "astronauts" already exists/);
        }
      });
    });

    it("add foreign key with if not exists set", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets");
        expect((await conn.foreignKeys("astronauts")).length).toBe(1);

        await assertNothingRaised(() =>
          conn.addForeignKey("astronauts", "rockets", { ifNotExists: true }),
        );
      });
    });

    it("add foreign key preserves existing column types", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        const columnFor = async (tableName: string, columnName: string) =>
          (await conn.columns(tableName)).find((column) => column.name === columnName);

        await assertNoChanges(
          async () => (await columnFor("astronauts", "rocket_id"))?.isBigint(),
          null,
          { from: true },
          () => conn.addForeignKey("astronauts", "rockets"),
        );
      });
    });

    it("schema dumping", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets");
        const output = await dumpTableSchema("astronauts");
        expect(output).toMatch(/\s+await ctx\.addForeignKey\("astronauts", "rockets"\);$/m);
      });
    });

    it("schema dumping with options", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        const output = await dumpTableSchema("fk_test_has_fk");
        if (adapterType === "sqlite") {
          expect(output).toMatch(
            /\s+await ctx\.addForeignKey\("fk_test_has_fk", "fk_test_has_pk", \{ column: "fk_id", primaryKey: "pk_id" \}\);$/m,
          );
        } else {
          expect(output).toMatch(
            /\s+await ctx\.addForeignKey\("fk_test_has_fk", "fk_test_has_pk", \{ column: "fk_id", primaryKey: "pk_id", name: "fk_name" \}\);$/m,
          );
        }
      });
    });

    it("schema dumping with custom fk ignore pattern", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        const originalPattern = SchemaDumper.fkIgnorePattern;
        SchemaDumper.fkIgnorePattern = /^ignored_/;
        await conn.addForeignKey("astronauts", "rockets", {
          name: "ignored_fk_astronauts_rockets",
        });

        const output = await dumpTableSchema("astronauts");
        expect(output).toMatch(/\s+await ctx\.addForeignKey\("astronauts", "rockets"\);$/m);

        SchemaDumper.fkIgnorePattern = originalPattern;
      });
    });

    it("schema dumping on delete and on update options", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          onDelete: "nullify",
          onUpdate: "cascade",
        });

        const output = await dumpTableSchema("astronauts");
        expect(output).toMatch(
          /\s+await ctx\.addForeignKey\("astronauts",.+onUpdate: "cascade",.+onDelete: "nullify" \}\);$/m,
        );
      });
    });

    it("add foreign key is reversible", async () => {
      const conn = await ambientConnection();
      await conn.dropTable("cities", "houses", { ifExists: true });

      try {
        const migration = new CreateCitiesAndHousesMigration();
        await migration.migrate("up");
        expect((await conn.foreignKeys("houses")).length).toBe(1);
        await migration.migrate("down");
      } finally {
        await conn.dropTable("cities", "houses", { ifExists: true });
      }
    });

    it("foreign key constraint is not cached incorrectly", async () => {
      const conn = await ambientConnection();
      await conn.dropTable("cities", "houses", { ifExists: true });

      try {
        const migration = new CreateCitiesAndHousesMigration();
        await migration.migrate("up");
        const output = await dumpTableSchema("houses");
        expect(output).toMatch(
          /\s+await ctx\.addForeignKey\("houses",.+onDelete: "cascade" \}\);$/m,
        );
        await migration.migrate("down");
      } finally {
        await conn.dropTable("cities", "houses", { ifExists: true });
      }
    });

    it("add foreign key with prefix", async () => {
      Base.tableNamePrefix = "p_";
      const migration = new CreateSchoolsAndClassesMigration();
      try {
        await migration.migrate("up");
        const conn = await ambientConnection();
        expect((await conn.foreignKeys("p_classes")).length).toBe(1);
      } finally {
        await migration.migrate("down");
        Base.tableNamePrefix = "";
      }
    });

    it("remove foreign key with prefix", async () => {
      Base.tableNamePrefix = "p_";
      const conn = await ambientConnection();
      try {
        const migration = new CreateSchoolsAndClassesMigration();
        await migration.migrate("up");
        expect((await conn.foreignKeys("p_classes")).length).toBe(1);

        await conn.removeForeignKey("p_classes");

        expect(await conn.foreignKeys("p_classes")).toHaveLength(0);
      } finally {
        await conn.dropTable("p_classes", "p_schools");
        Base.tableNamePrefix = "";
      }
    });

    it("add foreign key with suffix", async () => {
      Base.tableNameSuffix = "_s";
      const migration = new CreateSchoolsAndClassesMigration();
      try {
        await migration.migrate("up");
        const conn = await ambientConnection();
        expect((await conn.foreignKeys("classes_s")).length).toBe(1);
      } finally {
        await migration.migrate("down");
        Base.tableNameSuffix = "";
      }
    });

    it("remove foreign key with suffix", async () => {
      Base.tableNameSuffix = "_s";
      const conn = await ambientConnection();
      try {
        const migration = new CreateSchoolsAndClassesMigration();
        await migration.migrate("up");
        expect((await conn.foreignKeys("classes_s")).length).toBe(1);

        await conn.removeForeignKey("classes_s");

        expect(await conn.foreignKeys("classes_s")).toHaveLength(0);
      } finally {
        await conn.dropTable("classes_s", "schools_s");
        Base.tableNameSuffix = "";
      }
    });

    itIfSupports("deferrable_constraints", "deferrable foreign key", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        const deferrableClause = /\("id"\)\s+DEFERRABLE INITIALLY IMMEDIATE\W*$/i;
        const addTheKey = async (): Promise<void> => {
          await conn.addForeignKey("astronauts", "rockets", {
            column: "rocket_id",
            deferrable: "immediate",
          });
        };

        await self().assertQueriesMatch(deferrableClause, {}, addTheKey);

        const foreignKeys = await conn.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(1);

        const fk = foreignKeys[0];
        expect(fk.deferrable).toBe("immediate");
      });
    });

    itIfSupports("deferrable_constraints", "not deferrable foreign key", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          deferrable: false,
        });

        const foreignKeys = await conn.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(1);

        const fk = foreignKeys[0];
        expect(fk.deferrable).toBe(false);
      });
    });

    itIfSupports(
      "deferrable_constraints",
      "deferrable initially deferred foreign key",
      async () => {
        const conn = await ambientConnection();
        await withRocketTables(conn, async () => {
          await conn.addForeignKey("astronauts", "rockets", {
            column: "rocket_id",
            deferrable: "deferred",
          });

          const foreignKeys = await conn.foreignKeys("astronauts");
          expect(foreignKeys.length).toBe(1);

          const fk = foreignKeys[0];
          expect(fk.deferrable).toBe("deferred");
        });
      },
    );

    itIfSupports(
      "deferrable_constraints",
      "deferrable initially immediate foreign key",
      async () => {
        const conn = await ambientConnection();
        await withRocketTables(conn, async () => {
          await conn.addForeignKey("astronauts", "rockets", {
            column: "rocket_id",
            deferrable: "immediate",
          });

          const foreignKeys = await conn.foreignKeys("astronauts");
          expect(foreignKeys.length).toBe(1);

          const fk = foreignKeys[0];
          expect(fk.deferrable).toBe("immediate");
        });
      },
    );

    itIfSupports("deferrable_constraints", "schema dumping with defferable", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          deferrable: "immediate",
        });

        const output = await dumpTableSchema("astronauts");
        expect(output).toMatch(
          /\s+await ctx\.addForeignKey\("astronauts", "rockets", \{ deferrable: "immediate" \}\);$/m,
        );
      });
    });

    itIfSupports("deferrable_constraints", "schema dumping with disabled defferable", async () => {
      const conn = await ambientConnection();
      await withRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", {
          column: "rocket_id",
          deferrable: false,
        });

        const output = await dumpTableSchema("astronauts");
        expect(output).toMatch(/\s+await ctx\.addForeignKey\("astronauts", "rockets"\);$/m);
      });
    });

    itIfSupports(
      "deferrable_constraints",
      "schema dumping with defferable initially deferred",
      async () => {
        const conn = await ambientConnection();
        await withRocketTables(conn, async () => {
          await conn.addForeignKey("astronauts", "rockets", {
            column: "rocket_id",
            deferrable: "deferred",
          });

          const output = await dumpTableSchema("astronauts");
          expect(output).toMatch(
            /\s+await ctx\.addForeignKey\("astronauts", "rockets", \{ deferrable: "deferred" \}\);$/m,
          );
        });
      },
    );

    itIfSupports(
      "deferrable_constraints",
      "schema dumping with defferable initially immediate",
      async () => {
        const conn = await ambientConnection();
        await withRocketTables(conn, async () => {
          await conn.addForeignKey("astronauts", "rockets", {
            column: "rocket_id",
            deferrable: "immediate",
          });

          const output = await dumpTableSchema("astronauts");
          expect(output).toMatch(
            /\s+await ctx\.addForeignKey\("astronauts", "rockets", \{ deferrable: "immediate" \}\);$/m,
          );
        });
      },
    );

    itIfSupports(
      "deferrable_constraints",
      "schema dumping with special chars deferrable",
      async () => {
        const conn = await ambientConnection();
        await withRocketTables(conn, async () => {
          await conn.addReference("astronauts", "røcket", {
            foreignKey: { toTable: "rockets", deferrable: "deferred" },
          });

          const output = await dumpTableSchema("astronauts");
          expect(output).toMatch(
            /\s+await ctx\.addForeignKey\("astronauts", "rockets", \{ column: "røcket_id", deferrable: "deferred" \}\);$/m,
          );
        });
      },
    );

    it.skipIf(!currentAdapter("PostgreSQLAdapter"))(
      "foreign key to table in quoted schema",
      async () => {
        const conn = await ambientConnection();
        await withRocketTables(conn, async () => {
          try {
            await conn.execute('DROP SCHEMA IF EXISTS "Aerospace" CASCADE');
            await conn.execute('CREATE SCHEMA "Aerospace"');
            await conn.execute('CREATE TABLE "Aerospace".boosters (id serial primary key)');
            await conn.addColumn("astronauts", "booster_id", "integer");
            await conn.execute(`ALTER TABLE astronauts
ADD CONSTRAINT fk_booster FOREIGN KEY (booster_id) REFERENCES "Aerospace".boosters(id)
`);

            const fk = (await conn.foreignKeys("astronauts")).find((k) => k.name === "fk_booster");
            expect(fk).not.toBeUndefined();
            expect(fk!.toTable).toBe("Aerospace.boosters");
          } finally {
            await conn.execute('DROP SCHEMA IF EXISTS "Aerospace" CASCADE');
          }
        });
      },
    );
  });

  describe("ForeignKeyChangeColumnTest", () => {
    fixtures([], { useTransactionalTests: false });

    let connection: AbstractAdapter;
    let migration: CreateRocketsMigration;

    beforeEach(async () => {
      connection = await Base.leaseConnection();
      migration = new CreateRocketsMigration();
      await migration.migrate("up");
      Rocket.resetTableName();
      await Rocket.resetColumnInformation();
      Astronaut.resetTableName();
      await Astronaut.resetColumnInformation();
    });

    afterEach(async () => {
      await migration.migrate("down");
      Rocket.resetTableName();
      await Rocket.resetColumnInformation();
      Astronaut.resetTableName();
      await Astronaut.resetColumnInformation();
    });

    it("change column of parent table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.changeColumnNull(Rocket.tableName!, "name", false);

      const foreignKeys = await connection.foreignKeys(Astronaut.tableName!);
      expect(foreignKeys.length).toBe(1);

      const fk = foreignKeys[0];
      expect((await Rocket.first())!.name).toBe("myrocket");
      expect(fk.fromTable).toBe(Astronaut.tableName);
      expect(fk.toTable).toBe(Rocket.tableName);
    });

    it("rename column of child table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.renameColumn(Astronaut.tableName!, "name", "astronaut_name");

      const foreignKeys = await connection.foreignKeys(Astronaut.tableName!);
      expect(foreignKeys.length).toBe(1);

      const fk = foreignKeys[0];
      expect((await Rocket.first())!.name).toBe("myrocket");
      expect(fk.fromTable).toBe(Astronaut.tableName);
      expect(fk.toTable).toBe(Rocket.tableName);
    });

    it.skipIf(
      currentAdapter("Mysql2Adapter", "TrilogyAdapter") && !adapterSupports("rename_index"),
    )("rename reference column of child table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.renameColumn(Astronaut.tableName!, "rocket_id", "new_rocket_id");

      const foreignKeys = await connection.foreignKeys(Astronaut.tableName!);
      expect(foreignKeys.length).toBe(1);

      const fk = foreignKeys[0];
      expect((await Rocket.first())!.name).toBe("myrocket");
      expect(fk.fromTable).toBe(Astronaut.tableName);
      expect(fk.toTable).toBe(Rocket.tableName);
      expect(fk.column).toBe("new_rocket_id");
    });

    it("remove reference column of child table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.removeColumn(Astronaut.tableName!, "rocket_id");

      assertEmpty(await connection.foreignKeys(Astronaut.tableName!));
    });

    it("remove foreign key by column", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.removeForeignKey(Astronaut.tableName!, undefined, { column: "rocket_id" });

      assertEmpty(await connection.foreignKeys(Astronaut.tableName!));
    });

    it("remove foreign key by column in change table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.changeTable(Astronaut.tableName!, {}, async (t) => {
        await t.removeForeignKey(undefined, { column: "rocket_id" });
      });

      assertEmpty(await connection.foreignKeys(Astronaut.tableName!));
    });
  });

  describe("ForeignKeyChangeColumnWithPrefixTest", () => {
    fixtures([], { useTransactionalTests: false });

    beforeEach(() => {
      Base.tableNamePrefix = "p_";
    });

    afterEach(() => {
      Base.tableNamePrefix = "";
    });

    let connection: AbstractAdapter;
    let migration: CreateRocketsMigration;

    beforeEach(async () => {
      connection = await Base.leaseConnection();
      migration = new CreateRocketsMigration();
      await migration.migrate("up");
      Rocket.resetTableName();
      await Rocket.resetColumnInformation();
      Astronaut.resetTableName();
      await Astronaut.resetColumnInformation();
    });

    afterEach(async () => {
      await migration.migrate("down");
      Rocket.resetTableName();
      await Rocket.resetColumnInformation();
      Astronaut.resetTableName();
      await Astronaut.resetColumnInformation();
    });

    it("change column of parent table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.changeColumnNull(Rocket.tableName!, "name", false);

      const foreignKeys = await connection.foreignKeys(Astronaut.tableName!);
      expect(foreignKeys.length).toBe(1);

      const fk = foreignKeys[0];
      expect((await Rocket.first())!.name).toBe("myrocket");
      expect(fk.fromTable).toBe(Astronaut.tableName);
      expect(fk.toTable).toBe(Rocket.tableName);
    });

    it("rename column of child table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.renameColumn(Astronaut.tableName!, "name", "astronaut_name");

      const foreignKeys = await connection.foreignKeys(Astronaut.tableName!);
      expect(foreignKeys.length).toBe(1);

      const fk = foreignKeys[0];
      expect((await Rocket.first())!.name).toBe("myrocket");
      expect(fk.fromTable).toBe(Astronaut.tableName);
      expect(fk.toTable).toBe(Rocket.tableName);
    });

    it.skipIf(
      currentAdapter("Mysql2Adapter", "TrilogyAdapter") && !adapterSupports("rename_index"),
    )("rename reference column of child table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.renameColumn(Astronaut.tableName!, "rocket_id", "new_rocket_id");

      const foreignKeys = await connection.foreignKeys(Astronaut.tableName!);
      expect(foreignKeys.length).toBe(1);

      const fk = foreignKeys[0];
      expect((await Rocket.first())!.name).toBe("myrocket");
      expect(fk.fromTable).toBe(Astronaut.tableName);
      expect(fk.toTable).toBe(Rocket.tableName);
      expect(fk.column).toBe("new_rocket_id");
    });

    it("remove reference column of child table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.removeColumn(Astronaut.tableName!, "rocket_id");

      assertEmpty(await connection.foreignKeys(Astronaut.tableName!));
    });

    it("remove foreign key by column", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.removeForeignKey(Astronaut.tableName!, undefined, { column: "rocket_id" });

      assertEmpty(await connection.foreignKeys(Astronaut.tableName!));
    });

    it("remove foreign key by column in change table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.changeTable(Astronaut.tableName!, {}, async (t) => {
        await t.removeForeignKey(undefined, { column: "rocket_id" });
      });

      assertEmpty(await connection.foreignKeys(Astronaut.tableName!));
    });
  });

  describe("ForeignKeyChangeColumnWithSuffixTest", () => {
    fixtures([], { useTransactionalTests: false });

    beforeEach(() => {
      Base.tableNameSuffix = "_s";
    });

    afterEach(() => {
      Base.tableNameSuffix = "";
    });

    let connection: AbstractAdapter;
    let migration: CreateRocketsMigration;

    beforeEach(async () => {
      connection = await Base.leaseConnection();
      migration = new CreateRocketsMigration();
      await migration.migrate("up");
      Rocket.resetTableName();
      await Rocket.resetColumnInformation();
      Astronaut.resetTableName();
      await Astronaut.resetColumnInformation();
    });

    afterEach(async () => {
      await migration.migrate("down");
      Rocket.resetTableName();
      await Rocket.resetColumnInformation();
      Astronaut.resetTableName();
      await Astronaut.resetColumnInformation();
    });

    it("change column of parent table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.changeColumnNull(Rocket.tableName!, "name", false);

      const foreignKeys = await connection.foreignKeys(Astronaut.tableName!);
      expect(foreignKeys.length).toBe(1);

      const fk = foreignKeys[0];
      expect((await Rocket.first())!.name).toBe("myrocket");
      expect(fk.fromTable).toBe(Astronaut.tableName);
      expect(fk.toTable).toBe(Rocket.tableName);
    });

    it("rename column of child table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.renameColumn(Astronaut.tableName!, "name", "astronaut_name");

      const foreignKeys = await connection.foreignKeys(Astronaut.tableName!);
      expect(foreignKeys.length).toBe(1);

      const fk = foreignKeys[0];
      expect((await Rocket.first())!.name).toBe("myrocket");
      expect(fk.fromTable).toBe(Astronaut.tableName);
      expect(fk.toTable).toBe(Rocket.tableName);
    });

    it.skipIf(
      currentAdapter("Mysql2Adapter", "TrilogyAdapter") && !adapterSupports("rename_index"),
    )("rename reference column of child table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.renameColumn(Astronaut.tableName!, "rocket_id", "new_rocket_id");

      const foreignKeys = await connection.foreignKeys(Astronaut.tableName!);
      expect(foreignKeys.length).toBe(1);

      const fk = foreignKeys[0];
      expect((await Rocket.first())!.name).toBe("myrocket");
      expect(fk.fromTable).toBe(Astronaut.tableName);
      expect(fk.toTable).toBe(Rocket.tableName);
      expect(fk.column).toBe("new_rocket_id");
    });

    it("remove reference column of child table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.removeColumn(Astronaut.tableName!, "rocket_id");

      assertEmpty(await connection.foreignKeys(Astronaut.tableName!));
    });

    it("remove foreign key by column", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.removeForeignKey(Astronaut.tableName!, undefined, { column: "rocket_id" });

      assertEmpty(await connection.foreignKeys(Astronaut.tableName!));
    });

    it("remove foreign key by column in change table", async () => {
      const rocket = await Rocket.createBang({ name: "myrocket" });
      await rocket.astronauts.push(await Astronaut.createBang());

      await connection.changeTable(Astronaut.tableName!, {}, async (t) => {
        await t.removeForeignKey(undefined, { column: "rocket_id" });
      });

      assertEmpty(await connection.foreignKeys(Astronaut.tableName!));
    });
  });

  describe("CompositeForeignKeyTest", () => {
    fixtures([]);

    it("add composite foreign key raises without options", async () => {
      const conn = await ambientConnection();
      await withCompositeRocketTables(conn, async () => {
        const error = await assertRaises([StatementInvalid], {}, () =>
          conn.addForeignKey("astronauts", "rockets"),
        );

        const message = error.message;
        if (adapterType === "postgres") {
          expect(message).toMatch(
            /there is no unique constraint matching given keys for referenced table "rockets"/,
          );
        } else if (adapterType === "sqlite") {
          expect(message).toMatch(/foreign key mismatch - "astronauts" referencing "rockets"/);
        }
      });
    });

    it("add composite foreign key infers column", async () => {
      const conn = await ambientConnection();
      await withCompositeRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", { primaryKey: ["tenant_id", "id"] });

        const foreignKeys = await conn.foreignKeys("astronauts");
        expect(foreignKeys.length).toBe(1);

        const fk = foreignKeys[0];
        expect(fk.column).toEqual(["rocket_tenant_id", "rocket_id"]);
      });
    });

    it("add composite foreign key raises if column and primary key sizes mismatch", async () => {
      const conn = await ambientConnection();
      await withCompositeRocketTables(conn, async () => {
        await assertRaises(
          [ArgumentError],
          { match: ":column must reference all the :primary_key columns" },
          () =>
            conn.addForeignKey("astronauts", "rockets", {
              column: "rocket_id",
              primaryKey: ["tenant_id", "id"],
            }),
        );
      });
    });

    it("foreign key exists", async () => {
      const conn = await ambientConnection();
      await withCompositeRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", { primaryKey: ["tenant_id", "id"] });

        expect(await conn.foreignKeyExists("astronauts", "rockets")).toBeTruthy();
        expect(await conn.foreignKeyExists("astronauts", "stars")).toBeFalsy();
      });
    });

    it("foreign key exists by options", async () => {
      const conn = await ambientConnection();
      await withCompositeRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", { primaryKey: ["tenant_id", "id"] });

        expect(
          await conn.foreignKeyExists("astronauts", "rockets", {
            primaryKey: ["tenant_id", "id"],
          }),
        ).toBeTruthy();
        expect(
          await conn.foreignKeyExists("astronauts", "rockets", {
            column: ["rocket_tenant_id", "rocket_id"],
            primaryKey: ["tenant_id", "id"],
          }),
        ).toBeTruthy();

        expect(
          await conn.foreignKeyExists("astronauts", "rockets", {
            primaryKey: ["id", "tenant_id"],
          }),
        ).toBeFalsy();
        expect(
          await conn.foreignKeyExists("astronauts", "rockets", { primaryKey: "id" }),
        ).toBeFalsy();
        expect(
          await conn.foreignKeyExists("astronauts", "rockets", { column: "rocket_id" }),
        ).toBeFalsy();
      });
    });

    it("remove foreign key", async () => {
      const conn = await ambientConnection();
      await withCompositeRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", { primaryKey: ["tenant_id", "id"] });
        expect((await conn.foreignKeys("astronauts")).length).toBe(1);

        await conn.removeForeignKey("astronauts", "rockets");
        assertEmpty(await conn.foreignKeys("astronauts"));
      });
    });

    it("schema dumping", async () => {
      const conn = await ambientConnection();
      await withCompositeRocketTables(conn, async () => {
        await conn.addForeignKey("astronauts", "rockets", { primaryKey: ["tenant_id", "id"] });

        const output = await dumpTableSchema("astronauts");

        expect(output).toMatch(
          /\s+await ctx\.addForeignKey\("astronauts", "rockets", \{ column: \["rocket_tenant_id","rocket_id"\], primaryKey: \["tenant_id","id"\] \}\);$/m,
        );
      });
    });
  });
});
