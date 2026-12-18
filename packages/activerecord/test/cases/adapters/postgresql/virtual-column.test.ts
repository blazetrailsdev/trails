import { describe, expect, beforeAll, afterAll, vi } from "vitest";
import { File as FixtureFile } from "../../../../lib/fixture-set/file.js";
import { FIXTURES_ROOT as TS_FIXTURES_ROOT } from "../../../config.js";
import { describeIfPg, PostgreSQLAdapter } from "./test-helper.js";
import { itIfSupports } from "../../../support/supports.js";
import { FixtureSet } from "../../../../lib/fixtures.js";
import { fixtures } from "../../../support/use-fixtures.js";
import { virtualColumnFixtureData } from "../../../fixtures/virtual-columns.js";
import type { Column } from "../../../../lib/connection-adapters/postgresql/column.js";
import { Base } from "../../../../lib/index.js";
import { dumpTableSchema } from "../../../support/schema-dumping-helper.js";

beforeAll(() => {
  vi.stubEnv("AR_NO_AUTO_SCHEMA", "1");
});

afterAll(() => {
  vi.unstubAllEnvs();
});

fixtures([]);

describeIfPg("PostgreSQLAdapter", () => {
  let adapter: PostgreSQLAdapter;
  let VirtualColumn: any;

  beforeAll(async () => {
    adapter = (await Base.leaseConnection()) as PostgreSQLAdapter;
    const databaseVersion = await adapter.databaseVersion;
    await adapter.execute(`DROP TABLE IF EXISTS virtual_columns`);
    await adapter.createTable("virtual_columns", (t) => {
      t.string("name");
      t.virtual("upper_name", { type: "string", as: "UPPER(name)", stored: true });
      t.virtual("name_length", { type: "integer", as: "LENGTH(name)", stored: true });
      t.virtual("name_octet_length", { type: "integer", as: "OCTET_LENGTH(name)", stored: true });
      t.integer("column1");
      t.virtual("column2", { type: "integer", as: "column1 + 1", stored: true });
      if (databaseVersion >= 180000) {
        t.virtual("column3", { type: "integer", as: "column1 + 2", stored: false });
        t.virtual("column4", { type: "integer", as: "column1 + 3" });
      }
    });
    class VirtualColumnCls extends Base {
      static tableName = "virtual_columns";
      static {
        this.attribute("id", "integer");
      }
    }
    await VirtualColumnCls.loadSchema();
    VirtualColumn = VirtualColumnCls;
    await VirtualColumn.create({ name: "Rails" });
  });

  afterAll(async () => {
    await adapter.dropTable("virtual_columns", { ifExists: true }).catch(() => {});
  });
  describe("PostgresqlVirtualColumnTest", () => {
    itIfSupports("virtual_columns", "virtual column with full inserts", async () => {
      const partialInsertsWas = VirtualColumn.partialInserts;
      VirtualColumn.partialInserts = false;
      try {
        await expect(VirtualColumn.createBang({ name: "Rails" })).resolves.not.toThrow();
      } finally {
        VirtualColumn.partialInserts = partialInsertsWas;
      }
    });

    const findColumn = async (name: string) => {
      const cols = await adapter.columns("virtual_columns");
      return cols.find((c: any) => c.name === name);
    };

    itIfSupports("virtual_columns", "virtual column", async () => {
      const column = await findColumn("upper_name");
      expect(column!.isVirtual()).toBeTruthy();
      const row = await VirtualColumn.take();
      expect(row.upper_name).toBe("RAILS");
    });

    itIfSupports("virtual_columns", "stored column", async () => {
      const column = await findColumn("name_length");
      expect(column!.isVirtual()).toBeTruthy();
      if ((await adapter.databaseVersion) >= 180000) {
        expect((column as Column).isVirtualStored()).toBeTruthy();
      }
      const row = await VirtualColumn.take();
      expect(row.name_length).toBe(5);
    });

    itIfSupports("virtual_columns", "change table", async () => {
      await adapter.changeTable("virtual_columns", {}, async (t) => {
        await t.virtual("lower_name", { type: "string", as: "LOWER(name)", stored: true });
      });
      adapter.schemaCache.clearBang();
      await VirtualColumn.resetColumnInformation();
      await VirtualColumn.loadSchema();
      const column = await findColumn("lower_name");
      expect(column!.isVirtual()).toBeTruthy();
      if ((await adapter.databaseVersion) >= 180000) {
        expect((column as Column).isVirtualStored()).toBeTruthy();
      }
      const row = await VirtualColumn.take();
      expect(row.lower_name).toBe("rails");
    });

    itIfSupports("virtual_columns", "change table as stored false", async ({ skip }) => {
      skip((await adapter.databaseVersion) < 180000);
      await adapter.changeTable("virtual_columns", {}, async (t) => {
        await t.virtual("reversed_name", { type: "string", as: "REVERSE(name)", stored: false });
      });
      await VirtualColumn.resetColumnInformation();
      await VirtualColumn.loadSchema();
      const column = VirtualColumn.columnsHash()["reversed_name"] as Column;
      expect(column.isVirtual()).toBeTruthy();
      expect(column.isVirtualStored()).toBeFalsy();
      expect((await VirtualColumn.take()).reversed_name).toBe("sliaR");
    });

    itIfSupports("virtual_columns", "change table without stored option", async ({ skip }) => {
      skip((await adapter.databaseVersion) < 180000);
      await adapter.changeTable("virtual_columns", {}, async (t) => {
        await t.virtual("ascii_name", { type: "string", as: "ASCII(name)" });
      });
      await VirtualColumn.resetColumnInformation();
      await VirtualColumn.loadSchema();
      const column = VirtualColumn.columnsHash()["ascii_name"] as Column;
      expect(column.isVirtual()).toBeTruthy();
      expect(column.isVirtualStored()).toBeFalsy();
      expect((await VirtualColumn.take()).ascii_name).toBe("82");
    });

    itIfSupports("virtual_columns", "non persisted column", async ({ skip }) => {
      skip((await adapter.databaseVersion) >= 180000);
      await expect(
        adapter.changeTable("virtual_columns", {}, async (t) => {
          await t.virtual("invalid_definition", { type: "string", as: "LOWER(name)" });
        }),
      ).rejects.toThrow(
        /PostgreSQL versions before 18 do not support VIRTUAL \(not persisted\) generated columns\.\nSpecify 'stored: true' option for 'invalid_definition'/,
      );
    });

    itIfSupports("virtual_columns", "schema dumping", async () => {
      const output = await dumpTableSchema("virtual_columns");
      expect(output).toMatch(
        /t\.virtual\(\s*"upper_name",\s*\{\s*type:\s*"string",\s*as:\s*"upper\(\(name\)::text\)",\s*stored:\s*true\s*\}\s*\)/i,
      );
      expect(output).toMatch(
        /t\.virtual\(\s*"name_length",\s*\{\s*type:\s*"integer",\s*as:\s*"length\(\(name\)::text\)",\s*stored:\s*true\s*\}\s*\)/i,
      );
      expect(output).toMatch(
        /t\.virtual\(\s*"name_octet_length",\s*\{\s*type:\s*"integer",\s*as:\s*"octet_length\(\(name\)::text\)",\s*stored:\s*true\s*\}\s*\)/i,
      );
      expect(output).toMatch(
        /t\.virtual\(\s*"column2",\s*\{\s*type:\s*"integer",\s*as:\s*"\(column1 \+ 1\)",\s*stored:\s*true\s*\}\s*\)/i,
      );
      if ((await adapter.databaseVersion) >= 180000) {
        expect(output).toMatch(
          /t\.virtual\(\s*"column3",\s*\{\s*type:\s*"integer",\s*as:\s*"\(column1 \+ 2\)"\s*\}\s*\)/i,
        );
        expect(output).toMatch(
          /t\.virtual\(\s*"column4",\s*\{\s*type:\s*"integer",\s*as:\s*"\(column1 \+ 3\)"\s*\}\s*\)/i,
        );
      }
    });

    itIfSupports("virtual_columns", "build fixture sql", async () => {
      FixtureFile.registerModule(
        `${TS_FIXTURES_ROOT}/virtual_columns.ts`,
        virtualColumnFixtureData,
      );
      const [fixtures] = await FixtureSet.createFixtures(TS_FIXTURES_ROOT, "virtual_columns", {
        virtual_columns: VirtualColumn,
      });
      expect(fixtures.size()).toBe(2);
    });

    itIfSupports(
      "virtual_columns",
      "virtual column does not deduplicate with regular column",
      async () => {
        await adapter.createTable("regular_columns", { force: true }, (t) => {
          t.string("name");
        });
        try {
          class RegularModel extends Base {
            static {
              this.tableName = "regular_columns";
            }
          }

          VirtualColumn.columnsHash();
          await RegularModel.loadSchema();

          const regularCol = RegularModel.columnsHash()["name"] as unknown as {
            isVirtual(): boolean;
          };
          const virtualCol = VirtualColumn.columnsHash()["upper_name"];

          expect(virtualCol.isVirtual()).toBeTruthy();
          expect(regularCol.isVirtual()).toBeFalsy();
          expect(regularCol).not.toEqualRuby(virtualCol);

          const record = (await RegularModel.createBang({ name: "hello" })) as unknown as Base & {
            name: string;
          };
          await record.reload();
          expect(record.name).toBe("hello");
        } finally {
          await adapter.dropTable("regular_columns", { ifExists: true });
        }
      },
    );
  });
});
