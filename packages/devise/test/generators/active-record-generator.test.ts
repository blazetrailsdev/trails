import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Application, Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/generators";
import "@blazetrails/trailties/trailties/active-record";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { DeviseGenerator } from "../../lib/generators/active-record/devise-generator.js";

class ActiveRecordGeneratorApp extends Application {}
class ActiveRecordGeneratorTest extends TestCase {}
ActiveRecordGeneratorTest.tests(DeviseGenerator);
ActiveRecordGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^ActiveRecordGeneratorTest$/, ActiveRecordGeneratorTest);

class ActiveRecordEngineGeneratorTest extends TestCase {}
ActiveRecordEngineGeneratorTest.tests(DeviseGenerator);
ActiveRecordEngineGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^ActiveRecordEngineGeneratorTest$/, ActiveRecordEngineGeneratorTest);

let t: TestCase;
let configurations: ReturnType<typeof Base.configurations>;

beforeEach(async (context) => {
  t = context.testCase as TestCase;
  Trails.application = ActiveRecordGeneratorApp.instance();
  t.prepareDestination();
  File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
  await Trails.application.loadGenerators();
  configurations = Base.configurations();
  Base.configurations({ [String(Trails.env)]: { adapter: "sqlite3", database: ":memory:" } });
});

afterEach(() => {
  Base.configurations(configurations);
});

describe("ActiveRecordGeneratorTest", () => {
  it("all files are properly created with rails31 migration syntax", async () => {
    await t.runGenerator(["monster"]);
    await t.assertMigration("db/migrate/devise_create_monsters.ts", /async change\(\)/);
  });

  it("all files are properly created with changed db/migrate path in application configuration", async () => {
    const oldPaths = Trails.application!.config.paths().get("db/migrate");
    Trails.application!.config.paths().add("db/migrate", { with: "db2/migrate" });

    await t.runGenerator(["monster"]);
    await t.assertMigration("db2/migrate/devise_create_monsters.ts", /async change\(\)/);

    Trails.application!.config.paths()._root.set("db/migrate", oldPaths!);
  });

  it("all files for namespaced model are properly created", async () => {
    await t.runGenerator(["admin/monster"]);
    await t.assertMigration("db/migrate/devise_create_admin_monsters.ts", /async change\(\)/);
  });

  it("update model migration when model exists", async () => {
    await t.runGenerator(["monster"]);
    await t.assertFile("app/models/monster.ts");
    await t.runGenerator(["monster"]);
    await t.assertMigration("db/migrate/add_devise_to_monsters.ts");
  });

  it("update model migration when model exists with changed db/migrate path in application configuration", async () => {
    const oldPaths = Trails.application!.config.paths().get("db/migrate");
    Trails.application!.config.paths().add("db/migrate", { with: "db2/migrate" });

    await t.runGenerator(["monster"]);
    await t.assertFile("app/models/monster.ts");
    await t.runGenerator(["monster"]);

    await t.assertMigration("db2/migrate/add_devise_to_monsters.ts");

    Trails.application!.config.paths()._root.set("db/migrate", oldPaths!);
  });

  it("all files are properly deleted", async () => {
    await t.runGenerator(["monster"]);
    await t.runGenerator(["monster"]);
    await t.assertMigration("db/migrate/devise_create_monsters.ts");
    await t.assertMigration("db/migrate/add_devise_to_monsters.ts");
    await t.runGenerator(["monster"], { behavior: "revoke" });
    t.assertNoMigration("db/migrate/add_devise_to_monsters.ts");
    await t.assertMigration("db/migrate/devise_create_monsters.ts");
    await t.runGenerator(["monster"], { behavior: "revoke" });
    t.assertNoFile("app/models/monster.ts");
    t.assertNoMigration("db/migrate/devise_create_monsters.ts");
  });

  it("use string column type for ip addresses", async () => {
    await t.runGenerator(["monster"]);
    await t.assertMigration(
      "db/migrate/devise_create_monsters.ts",
      /t\.string {2}\("current_sign_in_ip"\)/,
    );
    await t.assertMigration(
      "db/migrate/devise_create_monsters.ts",
      /t\.string {2}\("last_sign_in_ip"\)/,
    );
  });

  it("do NOT add primary key type when NOT specified in rails generator", async () => {
    await t.runGenerator(["monster"]);
    await t.assertMigration(
      "db/migrate/devise_create_monsters.ts",
      /createTable\("monsters", async \(t\) =>/,
    );
  });

  it("add primary key type with rails 5 when specified in rails generator", async () => {
    await t.runGenerator(["monster", "--primary-key-type=uuid"]);
    await t.assertMigration(
      "db/migrate/devise_create_monsters.ts",
      /createTable\("monsters", \{ id: "uuid" \}, async \(t\) =>/,
    );
  });
});

class RailsEngine {}

async function simulateInsideEngine(namespace: object, block: () => Promise<void>): Promise<void> {
  const Generators = Trails.Generators!;
  const old = Generators.namespace;
  Generators.namespace = namespace as typeof old;
  try {
    await block();
  } finally {
    Generators.namespace = old;
  }
}

describe("ActiveRecordEngineGeneratorTest", () => {
  it("all files are properly created in rails 4.0", async () => {
    await simulateInsideEngine(RailsEngine, async () => {
      await t.runGenerator(["monster"]);

      await t.assertFile("app/models/rails_engine/monster.ts", /devise/);
      await t.assertFile("app/models/rails_engine/monster.ts", (content) => {
        expect(content).not.toMatch(/attr_accessible :email/);
      });
    });
  });
});
