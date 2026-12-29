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

class ActiveRecordGeneratorTrailsApp extends Application {}
class ActiveRecordGeneratorTrailsTest extends TestCase {}
ActiveRecordGeneratorTrailsTest.tests(DeviseGenerator);
ActiveRecordGeneratorTrailsTest.destination(Dir.mktmpdir());
registerSpecType(/^ActiveRecordGeneratorTrailsTest$/, ActiveRecordGeneratorTrailsTest);

let t: TestCase;
let configurations: ReturnType<typeof Base.configurations>;

beforeEach(async (context) => {
  t = context.testCase as TestCase;
  Trails.application = ActiveRecordGeneratorTrailsApp.instance();
  t.prepareDestination();
  File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
  await Trails.application.loadGenerators();
  configurations = Base.configurations();
  Base.configurations({ [String(Trails.env)]: { adapter: "sqlite3", database: ":memory:" } });
});

afterEach(() => {
  Base.configurations(configurations);
});

describe("ActiveRecordGeneratorTrailsTest", () => {
  it("awaits each column of an existing model's migration inside an async changeTable block", async () => {
    await t.runGenerator(["monster", "name:string"]);
    await t.runGenerator(["monster", "name:string"]);
    await t.assertMigration(
      "db/migrate/add_devise_to_monsters.ts",
      /changeTable\("monsters", async \(t\) => \{\n\s+\/\/ Database authenticatable\n\s+await t\.string\("email",/,
    );
    await t.assertMigration(
      "db/migrate/add_devise_to_monsters.ts",
      /\n\s+await t\.string\("name"\);/,
    );
    await t.assertMigration("db/migrate/add_devise_to_monsters.ts", /extends Migration\.get\(/);
  });

  it("names the PostgreSQL adapter in both migrations of a TypeScript app on PostgreSQL", async () => {
    Base.configurations({ [String(Trails.env)]: { adapter: "postgresql", database: "gallery" } });
    await t.runGenerator(["monster"]);
    await t.runGenerator(["monster"]);
    for (const name of ["devise_create_monsters", "add_devise_to_monsters"]) {
      await t.assertMigration(`db/migrate/${name}.ts`, (content) => {
        expect(content).toContain(
          'import type { PostgreSQLAdapter } from "@blazetrails/activerecord/connection-adapters/postgresql-adapter.js";',
        );
        expect(content).toContain("extends Migration.get<PostgreSQLAdapter>(");
        expect(content).toContain('// await t.inet    ("current_sign_in_ip");');
      });
    }
  });
});
