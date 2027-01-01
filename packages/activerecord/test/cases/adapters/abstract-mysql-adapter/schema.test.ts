import { describe, it, beforeEach, afterEach, expect } from "vitest";
import { assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";
import { leaseMysqlAdapter, Mysql2Adapter, MYSQL_TEST_CONFIG } from "./test-helper.js";
import { Base } from "../../../../lib/base.js";
import { Post } from "../../../models/post.js";
import { fixtures } from "../../../support/use-fixtures.js";
import { currentAdapter } from "../../../support/adapter-helper.js";

describe.runIf(currentAdapter("Mysql2Adapter"))("Mysql2Adapter", () => {
  let adapter: Mysql2Adapter;
  beforeEach(async () => {
    adapter = await leaseMysqlAdapter();
  });

  describe("SchemaTest", () => {
    fixtures(["posts"], { usesTransaction: ["float limits", "drop temporary table"] });

    it("float limits", async () => {
      await adapter.createTable("mysql_doubles", { force: true }, (t: any) => {
        t.float("float_no_limit");
        t.float("float_short", { limit: 5 });
        t.float("float_long", { limit: 53 });
        t.float("float_23", { limit: 23 });
        t.float("float_24", { limit: 24 });
        t.float("float_25", { limit: 25 });
      });

      try {
        const cols = (await adapter.columns("mysql_doubles")) as Array<{
          name: string;
          limit: number | null;
        }>;
        const col = (name: string) => cols.find((c) => c.name === name)!;

        expect(col("float_no_limit").limit).toBe(24);
        expect(col("float_short").limit).toBe(24);
        expect(col("float_long").limit).toBe(53);
        expect(col("float_23").limit).toBe(24);
        expect(col("float_24").limit).toBe(24);
        expect(col("float_25").limit).toBe(53);
      } finally {
        await adapter.dropTable("mysql_doubles", { ifExists: true });
      }
    });

    async function withOmgPost(
      fn: (omgPost: typeof Base, db: string) => Promise<void>,
    ): Promise<void> {
      const db = await adapter.currentDatabase();
      const table = Post.tableName;
      const omgpost = class extends Base {};
      omgpost.inheritanceColumn = "disabled";
      omgpost.tableName = `${db}.${table}`;
      Object.defineProperty(omgpost, "name", { value: "Post" });
      await fn(omgpost, db!);
    }

    it("schema", async () => {
      await withOmgPost(async (OmgPost) => {
        expect(await (OmgPost as any).first()).toBeTruthy();
      });
    });

    it("primary key", async () => {
      await withOmgPost(async (OmgPost) => {
        const name = OmgPost.tableName!;
        expect(await adapter.primaryKey(name)).toBe("id");
      });
    });

    it("data source exists?", async () => {
      await withOmgPost(async (OmgPost) => {
        const name = OmgPost.tableName!;
        expect(await adapter.dataSourceExists(name)).toBeTruthy();
      });
    });

    it("data source exists wrong schema", async () => {
      const db = await adapter.currentDatabase();
      expect(await adapter.dataSourceExists(`${db}.zomg`)).toBeFalsy();
    });

    it("dump indexes", async () => {
      const indexes = (await adapter.indexes("key_tests")).sort((a, b) =>
        a.name.localeCompare(b.name),
      );
      expect(indexes.length).toEqual(3);
      const byName = (n: string) => indexes.find((i) => i.name === n)!;
      expect(byName("index_key_tests_on_snack").using).toBe("btree");
      expect(byName("index_key_tests_on_snack").type).toBeUndefined();
      expect(byName("index_key_tests_on_pizza").using).toBe("btree");
      expect(byName("index_key_tests_on_pizza").type).toBeUndefined();
      expect(byName("index_key_tests_on_awesome").using).toBeUndefined();
      expect(byName("index_key_tests_on_awesome").type).toBe("fulltext");
    });

    it("drop temporary table", async () => {
      await adapter.transaction(async () => {
        await adapter.createTable("temp_table", { temporary: true });
        await assertNothingRaised(async () => {
          // eslint-disable-next-line blazetrails/require-table-teardown
          await adapter.dropTable("temp_table", { temporary: true });
        });
      });
    });
  });
});

describe.runIf(currentAdapter("Mysql2Adapter"))("MySQLAnsiQuotesTest", () => {
  let ansi: Mysql2Adapter | undefined;
  beforeEach(() => {
    ansi = new Mysql2Adapter({ ...MYSQL_TEST_CONFIG, variables: { sql_mode: "ANSI_QUOTES" } });
  });
  afterEach(async () => {
    await ansi?.disconnectBang();
    ansi = undefined;
  });

  it("primary key method with ansi quotes", async () => {
    const a = ansi!;
    expect(await a.primaryKey("topics")).toBe("id");
  });

  it("foreign keys method with ansi quotes", async () => {
    const a = ansi!;
    const fks = await a.foreignKeys("lessons_students");
    expect(fks.map((fk) => [fk.fromTable, fk.toTable, fk.onDelete])).toEqual([
      ["lessons_students", "students", "cascade"],
    ]);
  });
});
