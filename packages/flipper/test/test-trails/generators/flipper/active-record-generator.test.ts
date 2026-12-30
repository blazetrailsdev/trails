import { Base } from "@blazetrails/activerecord";
import { assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { Error as ThorError } from "@blazetrails/thor/error";
import { Application, Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/generators";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import "@blazetrails/trailties/trailties/active-record";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActiveRecordGenerator } from "../../../../lib/generators/flipper/active-record-generator.js";
import { runMigrationFile, silence } from "../../helper.js";

class FlipperGeneratorApp extends Application {}
class FlipperActiveRecordGeneratorTest extends TestCase {}
FlipperActiveRecordGeneratorTest.tests(ActiveRecordGenerator);
FlipperActiveRecordGeneratorTest.destination(
  File.expandPath("../../../../tmp/active-record", import.meta.dirname),
);
registerSpecType(/^FlipperActiveRecordGeneratorTest$/, FlipperActiveRecordGeneratorTest);

let t: TestCase;

describe("FlipperActiveRecordGeneratorTest", () => {
  beforeEach(async (context) => {
    t = context.testCase as TestCase;
    Trails.application = FlipperGeneratorApp.instance();
    await Trails.application.loadGenerators();
    t.prepareDestination();
    File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
  });

  afterEach(() => t.rmRf(t.destinationRoot));

  it("generates migration", async () => {
    await t.runGenerator();
    const migrationVersion = `${Trails.RAILS_VERSION.MAJOR}.${Trails.RAILS_VERSION.MINOR}`;
    await t.assertMigration(
      "db/migrate/create_flipper_tables.ts",
      `import { Migration } from "@blazetrails/activerecord";

export class CreateFlipperTables extends Migration.get(${migrationVersion}) {
  async up(): Promise<void> {
    await this.createTable("flipper_features", (t) => {
      t.string("key", { null: false });
      t.timestamps({ null: false });
    });
    await this.addIndex("flipper_features", "key", { unique: true });

    await this.createTable("flipper_gates", (t) => {
      t.string("feature_key", { null: false });
      t.string("key", { null: false });
      t.text("value");
      t.timestamps({ null: false });
    });
    await this.addIndex("flipper_gates", ["feature_key", "key", "value"], { unique: true, length: { value: 255 } });
  }

  async down(): Promise<void> {
    await this.dropTable("flipper_gates");
    await this.dropTable("flipper_features");
  }
}
`,
    );
  });

  it("generates migration with table prefix", async () => {
    await t.runGenerator(["--table-prefix=cross_product_"]);
    const migrationVersion = `${Trails.RAILS_VERSION.MAJOR}.${Trails.RAILS_VERSION.MINOR}`;
    await t.assertMigration(
      "db/migrate/create_cross_product_flipper_tables.ts",
      `import { Migration } from "@blazetrails/activerecord";

export class CreateCrossProductFlipperTables extends Migration.get(${migrationVersion}) {
  async up(): Promise<void> {
    await this.createTable("cross_product_flipper_features", (t) => {
      t.string("key", { null: false });
      t.timestamps({ null: false });
    });
    await this.addIndex("cross_product_flipper_features", "key", { unique: true, name: "index_cross_product_flipper_features_on_key" });

    await this.createTable("cross_product_flipper_gates", (t) => {
      t.string("feature_key", { null: false });
      t.string("key", { null: false });
      t.text("value");
      t.timestamps({ null: false });
    });
    await this.addIndex("cross_product_flipper_gates", ["feature_key", "key", "value"], { unique: true, length: { value: 255 }, name: "index_cross_product_flipper_gates_on_keys" });
  }

  async down(): Promise<void> {
    await this.dropTable("cross_product_flipper_gates");
    await this.dropTable("cross_product_flipper_features");
  }
}
`,
    );
  });

  it("generates runnable migration with table prefix without trailing underscore", async () => {
    await t.runGenerator(["--table-prefix=cross_app"]);
    await t.assertMigration(
      "db/migrate/create_cross_appflipper_tables.ts",
      /class CreateCrossAppflipperTables /,
    );

    await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
    try {
      await silence(() =>
        runMigrationFile(
          t.migrationFileName("db/migrate/create_cross_appflipper_tables.ts")!,
          "up",
        ),
      );
      const connection = await Base.leaseConnection();
      expect(await connection.tableExists("cross_appflipper_features")).toBeTruthy();
      expect(await connection.tableExists("cross_appflipper_gates")).toBeTruthy();
    } finally {
      await Base.removeConnection();
    }
  });

  it("rejects table prefix that cannot name a migration", async () => {
    for (const prefix of ["CrossApp_", "cross-app_"]) {
      const error = await assertRaises([ThorError], {}, () =>
        t.runGenerator([`--table-prefix=${prefix}`], { debug: true }),
      );
      expect(error.message).toMatch(/lowercase letters, numbers and underscores/);
      expect(Dir.glob(File.join(t.destinationRoot, "db/migrate/*.ts"))).toHaveLength(0);
    }
  });
});
