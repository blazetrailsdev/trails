import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { assertMatch } from "@blazetrails/activesupport/testing/assertions";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { Application } from "../../lib/application.js";
import { Trails } from "../../lib/trails.js";
import "../../lib/trailties/active-record.js";
import "../../lib/test-unit/trailtie.js";
import { TestCase } from "../../lib/generators/test-case.js";

class MigrationGeneratorForceApp extends Application {}
class MigrationGeneratorForceTest extends TestCase {}
MigrationGeneratorForceTest.destination(Dir.mktmpdir());
registerSpecType(/^MigrationGeneratorForceTest$/, MigrationGeneratorForceTest);
let t: TestCase;

beforeAll(async () => {
  await MigrationGeneratorForceApp.instance().loadGenerators();
  const { MigrationGenerator } =
    await import("../../lib/generators/trails/migration/migration-generator.js");
  MigrationGeneratorForceTest.tests(MigrationGenerator);
});

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
  File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
  Trails.application = MigrationGeneratorForceApp.instance();
});

describe("MigrationGeneratorForceTest", () => {
  it("--force replaces an existing create_users migration", async () => {
    const args = [
      "CreateUsers",
      "email_address:string!:uniq",
      "password_digest:string!",
      "--force",
    ];
    await t.runGenerator(args);
    await t.runGenerator(args);

    expect(Dir.glob(`${t.destinationRoot}/db/migrate/*_create_users.ts`)).toHaveLength(1);
    await t.assertMigration("db/migrate/create_users.ts", (content) =>
      t.assertMethod("change", content, (change) => {
        assertMatch(/t\.string\("email_address", \{ null: false \}\)/, change);
        assertMatch(/addIndex\("users", "email_address", \{ unique: true \}\)/, change);
      }),
    );
  });

  it.each([
    [[], '"author", { foreignKey: true }', '"owner", { polymorphic: true }'],
    [
      ["--primary-key-type=uuid"],
      '"author", { foreignKey: true, type: "uuid" }',
      '"owner", { polymorphic: true, type: "uuid" }',
    ],
  ])("writes a reference's options with %j", async (args, author, owner) => {
    const attributes = ["author:references", "owner:references{polymorphic}"];
    await t.runGenerator(["CreateBooks", ...attributes, ...args]);
    await t.runGenerator(["AddOwnersToBooks", ...attributes, ...args]);

    await t.assertMigration("db/migrate/create_books.ts", (content) => {
      expect(content).toContain(`t.references(${author});`);
      expect(content).toContain(`t.references(${owner});`);
    });
    await t.assertMigration("db/migrate/add_owners_to_books.ts", (content) => {
      expect(content).toContain(`this.addReference("books", ${author});`);
      expect(content).toContain(`this.addReference("books", ${owner});`);
    });
  });

  it("names the adapter in a TypeScript migration for a PostgreSQL database", async () => {
    const originalConfigurations = Base.configurations();
    Base.configurations({
      test: { primary: { adapter: "postgresql" }, cache: { adapter: "sqlite3" } },
    });
    try {
      await t.runGenerator(["CreateBooks", "title:string"]);
      await t.runGenerator(["AddTitleToBooks", "title:string"]);
      await t.runGenerator(["CreateEntries", "--database=cache"]);
      File.delete(File.join(t.destinationRoot, "tsconfig.json"));
      await t.runGenerator(["CreateAuthors"]);
    } finally {
      Base.configurations(originalConfigurations);
    }

    for (const name of ["create_books", "add_title_to_books"]) {
      await t.assertMigration(`db/migrate/${name}.ts`, (content) => {
        expect(content).toContain(
          'import type { PostgreSQLAdapter } from "@blazetrails/activerecord/connection-adapters/postgresql-adapter.js";',
        );
        expect(content).toContain("extends Migration.get<PostgreSQLAdapter>(");
      });
    }
    for (const file of ["create_entries.ts", "create_authors.js"]) {
      const [path] = Dir.glob(`${t.destinationRoot}/db/migrate/*_${file}`);
      const content = File.read(path);
      expect(content).toContain("extends Migration.get(");
      expect(content).not.toContain("PostgreSQLAdapter");
    }
  });
});
