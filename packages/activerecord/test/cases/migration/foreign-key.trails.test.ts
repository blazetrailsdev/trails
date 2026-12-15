import { describe, it, expect } from "vitest";
import { ArgumentError } from "@blazetrails/activemodel";
import { StatementInvalid } from "../../../lib/errors.js";
import { fixtures } from "../../support/use-fixtures.js";
import {
  ambientConnection,
  withCompositeRocketTables,
  withRocketTables,
} from "../../support/rocket-tables.js";
import { Base } from "../../../lib/base.js";
import { adapterType } from "../../support/test-adapter.js";
import { ForeignKeyDefinition } from "../../../lib/connection-adapters/abstract/schema-definitions.js";
import { aryDelete } from "@blazetrails/ruby-compat/array";

describe("removeForeignKey option narrowing", () => {
  fixtures([], { useTransactionalTests: false });

  const addBothRocketForeignKeys = async (conn: Awaited<ReturnType<typeof ambientConnection>>) => {
    await conn.addForeignKey("astronauts", "rockets", {
      column: "rocket_id",
      onDelete: "cascade",
    });
    await conn.addForeignKey("astronauts", "rockets", {
      column: "favorite_rocket_id",
      onDelete: "nullify",
    });
  };

  it("narrows on onDelete: nullify when no column is given, per adapter", async () => {
    const conn = await ambientConnection();
    await withRocketTables(conn, async () => {
      await addBothRocketForeignKeys(conn);

      if (adapterType === "sqlite") {
        await conn.removeForeignKey("astronauts", "rockets", { onDelete: "nullify" });
        const remaining = await conn.foreignKeys("astronauts");
        expect(remaining.map((fk) => fk.column)).toEqual(["rocket_id"]);
      } else {
        await expect(
          conn.removeForeignKey("astronauts", "rockets", { onDelete: "nullify" }),
        ).rejects.toThrow(ArgumentError);
        expect(await conn.foreignKeys("astronauts")).toHaveLength(2);
      }
    });
  });

  it("narrows on onDelete: cascade when two foreign keys share from_table and to_table", async () => {
    const conn = await ambientConnection();
    await withRocketTables(conn, async () => {
      await addBothRocketForeignKeys(conn);

      await conn.removeForeignKey("astronauts", "rockets", { onDelete: "cascade" });

      const remaining = await conn.foreignKeys("astronauts");
      expect(remaining.map((fk) => fk.column)).toEqual(["favorite_rocket_id"]);
      expect(remaining[0].onDelete).toBe("nullify");
    });
  });
});

describe("removeForeignKey without a matching foreign key", () => {
  fixtures([], { useTransactionalTests: false });

  it("inspects the lookup options with Symbol keys", async () => {
    const conn = await ambientConnection();
    await withRocketTables(conn, async () => {
      const e = await conn
        .removeForeignKey("astronauts", undefined, { column: "rocket_id" })
        .catch((e) => e);
      expect(e).toBeInstanceOf(ArgumentError);
      expect(e.message).toBe(`Table 'astronauts' has no foreign key for {:column=>"rocket_id"}`);
    });
  });
});

describe("renameColumn under a table_name_prefix", () => {
  fixtures([], { useTransactionalTests: false });

  it("keeps the foreign key pointing at the prefixed table", async () => {
    const conn = await ambientConnection();
    Base.tableNamePrefix = "p_";
    await conn.createTable("p_rockets", { force: true }, () => {});
    await conn.createTable("p_astronauts", { force: true }, (t) => {
      t.references("rocket", { foreignKey: true });
    });
    try {
      await conn.renameColumn("p_astronauts", "rocket_id", "new_rocket_id");

      const foreignKeys = await conn.foreignKeys("p_astronauts");
      expect(foreignKeys.length).toBe(1);
      expect(foreignKeys[0].toTable).toBe("p_rockets");
      expect(foreignKeys[0].column).toBe("new_rocket_id");
    } finally {
      await conn.dropTable("p_astronauts", "p_rockets", { ifExists: true });
      Base.tableNamePrefix = "";
    }
  });
});

describe.skipIf(adapterType !== "sqlite")("removeColumn against a composite foreign key", () => {
  fixtures([], { useTransactionalTests: false });

  it("keeps the composite foreign key when a member column is removed", async () => {
    const conn = await ambientConnection();
    await withCompositeRocketTables(conn, async () => {
      await conn.addForeignKey("astronauts", "rockets", { primaryKey: ["tenant_id", "id"] });

      const error = await conn.removeColumn("astronauts", "rocket_tenant_id").then(
        () => undefined,
        (err: unknown) => err,
      );

      expect(error).toBeInstanceOf(StatementInvalid);
      expect((error as Error).message).toMatch(
        /unknown column "rocket_tenant_id" in foreign key definition/,
      );

      const foreignKeys = await conn.foreignKeys("astronauts");
      expect(foreignKeys.length).toBe(1);
      expect(foreignKeys[0].column).toEqual(["rocket_tenant_id", "rocket_id"]);
    });
  });
});

describe("ForeignKeyDefinition", () => {
  it("is a Struct, so Array#delete removes an equal but distinct definition", () => {
    const options = { column: "rocket_id", primaryKey: "id", name: "fk_rails_78146ddd2e" };
    const foreignKeys = [
      new ForeignKeyDefinition("astronauts", "rockets", { ...options }),
      new ForeignKeyDefinition("astronauts", "planets", { ...options, column: "planet_id" }),
    ];
    const fkey = new ForeignKeyDefinition("astronauts", "rockets", { ...options });

    expect(foreignKeys[0]).not.toBe(fkey);
    const removed = foreignKeys[0];
    expect(aryDelete(foreignKeys, fkey)).toBe(removed);
    expect(foreignKeys.map((fk) => fk.toTable)).toEqual(["planets"]);
  });
});
