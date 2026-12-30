import { Base, type Migration } from "@blazetrails/activerecord";
import { constantize } from "@blazetrails/activesupport";
import { assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFLoad } from "@blazetrails/ruby-compat/load";
import { Error as ThorError } from "@blazetrails/thor/error";
import { Application, Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/generators";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import "@blazetrails/trailties/trailties/active-record";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActiveRecordGenerator } from "../../../../lib/generators/flipper/active-record-generator.js";
import { UpdateGenerator } from "../../../../lib/generators/flipper/update-generator.js";
import { runMigrationFile, silence } from "../../helper.js";

const ROOT = File.expandPath("../../../../tmp/generators", import.meta.dirname);

class FlipperGeneratorApp extends Application {}
class UpdateGeneratorTest extends TestCase {}
UpdateGeneratorTest.tests(UpdateGenerator);
UpdateGeneratorTest.destination(ROOT);
registerSpecType(/^UpdateGeneratorTest$/, UpdateGeneratorTest);

let t: TestCase;

const migrate = (name: string, direction: "up" | "down") =>
  silence(() => (constantize(name) as typeof Migration).migrate(direction));

async function requireMigrations(): Promise<void> {
  for (const file of Dir.glob(`${ROOT}/db/migrate/*.ts`)) {
    await expect(rbFLoad(file)).resolves.not.toThrow();
  }
}

describe("UpdateGeneratorTest", () => {
  beforeEach(async (context) => {
    t = context.testCase as TestCase;
    Trails.application = FlipperGeneratorApp.instance();
    await Trails.application.loadGenerators();
    t.prepareDestination();
    File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
    await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
  });

  afterEach(async () => {
    await Base.removeConnection();
    t.rmRf(t.destinationRoot);
  });

  it("generates migrations", async () => {
    await t.runGenerator();

    await t.assertMigration("db/migrate/create_flipper_tables.ts", async (migration) => {
      await t.assertMethod("up", migration, (up) => {
        expect(up).toMatch(/createTable\("flipper_features"/);
        expect(up).toMatch(/createTable\("flipper_gates"/);
      });

      await t.assertMethod("down", migration, (down) => {
        expect(down).toMatch(/dropTable\("flipper_features"/);
        expect(down).toMatch(/dropTable\("flipper_gates"/);
      });
    });

    await t.assertMigration(
      "db/migrate/change_flipper_gates_value_to_text.ts",
      async (migration) => {
        for (const _dir of ["up", "down"]) {
          await t.assertMethod("up", migration, (method) => {
            expect(method).toMatch(/changeColumn/);
          });
        }
      },
    );

    await requireMigrations();
    const connection = await Base.leaseConnection();

    await migrate("CreateFlipperTables", "up");
    expect(await connection.tableExists("flipper_features")).toBeTruthy();
    expect(await connection.tableExists("flipper_gates")).toBeTruthy();

    expect(await connection.columnExists("flipper_gates", "value", "string")).toBeTruthy();
    await migrate("ChangeFlipperGatesValueToText", "up");
    expect(await connection.columnExists("flipper_gates", "value", "text")).toBeTruthy();

    await migrate("ChangeFlipperGatesValueToText", "down");
    expect(await connection.columnExists("flipper_gates", "value", "string")).toBeTruthy();

    await migrate("CreateFlipperTables", "down");
    expect(await connection.tableExists("flipper_features")).toBeFalsy();
    expect(await connection.tableExists("flipper_gates")).toBeFalsy();
  });

  it("ChangeFlipperGatesValueToText is a noop if value is already text", async () => {
    UpdateGeneratorTest.tests(ActiveRecordGenerator);
    await t.runGenerator();

    UpdateGeneratorTest.tests(UpdateGenerator);
    await t.runGenerator();

    await t.assertMigration("db/migrate/create_flipper_tables.ts", async (migration) => {
      await t.assertMethod("up", migration, (up) => {
        expect(up).toMatch(/text\("value"/);
      });
    });

    await t.assertMigration("db/migrate/change_flipper_gates_value_to_text.ts");

    await requireMigrations();
    const connection = await Base.leaseConnection();

    await migrate("CreateFlipperTables", "up");
    expect(await connection.columnExists("flipper_gates", "value", "text")).toBeTruthy();

    await expect(migrate("ChangeFlipperGatesValueToText", "up")).resolves.not.toThrow();
    expect(await connection.columnExists("flipper_gates", "value", "text")).toBeTruthy();
  });

  it("generates migrations with a table prefix", async () => {
    await t.runGenerator(["--table-prefix=cross_product_"]);

    await t.assertMigration("db/migrate/create_cross_product_flipper_tables.ts", (migration) => {
      expect(migration).toMatch(/class CreateCrossProductFlipperTables/);
      expect(migration).toMatch(/createTable\("cross_product_flipper_features"/);
      expect(migration).toMatch(/createTable\("cross_product_flipper_gates"/);
      expect(migration).toMatch(/name: "index_cross_product_flipper_gates_on_keys"/);
    });

    await t.assertMigration(
      "db/migrate/change_cross_product_flipper_gates_value_to_text.ts",
      (migration) => {
        expect(migration).toMatch(/class ChangeCrossProductFlipperGatesValueToText/);
        expect(migration).toMatch(/columnExists\("cross_product_flipper_gates"/);
        expect(migration).toMatch(/indexes\("cross_product_flipper_gates"\)/);
        expect(migration).toMatch(
          /removeIndex\("cross_product_flipper_gates", undefined, \{ name: gateIndex\.name/,
        );
        expect(migration).toMatch(/changeColumn\("cross_product_flipper_gates"/);
        expect(migration).toMatch(/name: "index_cross_product_flipper_gates_on_keys"/);
      },
    );

    await requireMigrations();
    const connection = await Base.leaseConnection();

    await migrate("CreateCrossProductFlipperTables", "up");
    expect(await connection.tableExists("cross_product_flipper_features")).toBeTruthy();
    expect(await connection.tableExists("cross_product_flipper_gates")).toBeTruthy();
    expect(
      await connection.columnExists("cross_product_flipper_gates", "value", "string"),
    ).toBeTruthy();

    await migrate("ChangeCrossProductFlipperGatesValueToText", "up");
    expect(
      await connection.columnExists("cross_product_flipper_gates", "value", "text"),
    ).toBeTruthy();
  });

  it("generates runnable migrations with a table prefix without a trailing underscore", async () => {
    await t.runGenerator(["--table-prefix=cross_app"]);
    await t.assertMigration(
      "db/migrate/create_cross_appflipper_tables.ts",
      /class CreateCrossAppflipperTables /,
    );
    await t.assertMigration(
      "db/migrate/change_cross_appflipper_gates_value_to_text.ts",
      /class ChangeCrossAppflipperGatesValueToText /,
    );

    const connection = await Base.leaseConnection();
    await silence(() =>
      runMigrationFile(t.migrationFileName("db/migrate/create_cross_appflipper_tables.ts")!, "up"),
    );
    expect(await connection.tableExists("cross_appflipper_features")).toBeTruthy();
    expect(await connection.columnExists("cross_appflipper_gates", "value", "string")).toBeTruthy();

    await silence(() =>
      runMigrationFile(
        t.migrationFileName("db/migrate/change_cross_appflipper_gates_value_to_text.ts")!,
        "up",
      ),
    );
    expect(await connection.columnExists("cross_appflipper_gates", "value", "text")).toBeTruthy();
  });

  it("runs migrations with a global table_name_prefix and table_name_suffix", async () => {
    const originalPrefix = Base.tableNamePrefix;
    const originalSuffix = Base.tableNameSuffix;
    try {
      Base.tableNamePrefix = "app_";
      Base.tableNameSuffix = "_v1";

      await t.runGenerator();
      await requireMigrations();
      const connection = await Base.leaseConnection();

      await migrate("CreateFlipperTables", "up");
      expect(await connection.columnExists("app_flipper_gates_v1", "value", "string")).toBeTruthy();

      await migrate("ChangeFlipperGatesValueToText", "up");
      expect(await connection.columnExists("app_flipper_gates_v1", "value", "text")).toBeTruthy();
      expect(
        await connection.indexExists("app_flipper_gates_v1", ["feature_key", "key", "value"], {
          unique: true,
        }),
      ).toBeTruthy();

      await expect(migrate("ChangeFlipperGatesValueToText", "up")).resolves.not.toThrow();
    } finally {
      Base.tableNamePrefix = originalPrefix;
      Base.tableNameSuffix = originalSuffix;
    }
  });

  it("rejects a table prefix that cannot name a migration", async () => {
    for (const prefix of ["CrossApp_", "cross-app_"]) {
      const error = await assertRaises([ThorError], {}, () =>
        t.runGenerator([`--table-prefix=${prefix}`], { debug: true }),
      );
      expect(error.message).toMatch(/lowercase letters, numbers and underscores/);
      expect(Dir.glob(File.join(t.destinationRoot, "db/migrate/*.ts"))).toHaveLength(0);
    }
  });
});
