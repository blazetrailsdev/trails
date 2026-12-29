import { Base } from "@blazetrails/activerecord";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { Application, Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/generators";
import "@blazetrails/trailties/trailties/active-record";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AASMGenerator } from "../../lib/generators/active-record/aasm-generator.js";
import { Work } from "../models/active-record/work.js";
import { loadSchema } from "../support/schema.js";
import "../test-helper.js";

class AasmGeneratorApp extends Application {}
class AASMGeneratorTest extends TestCase {}
AASMGeneratorTest.tests(AASMGenerator);
AASMGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^ActiveRecord::Generators::AASMGenerator$/, AASMGeneratorTest);

beforeAll(async () => {
  await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
});

loadSchema(Work);

let t: TestCase;
let configurations: ReturnType<typeof Base.configurations>;

beforeEach(async (context) => {
  t = context.testCase as TestCase;
  Trails.application = AasmGeneratorApp.instance();
  t.prepareDestination();
  File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
  await Trails.application.loadGenerators();
  configurations = Base.configurations();
  Base.configurations({ [String(Trails.env)]: { adapter: "sqlite3", database: ":memory:" } });
});

afterEach(() => {
  Base.configurations(configurations);
});

describe("ActiveRecord::Generators::AASMGenerator", () => {
  it("creates model with aasm block for default column_name", async () => {
    await t.runGenerator(["user"]);
    await t.assertFile(
      "app/models/user.ts",
      /include\(this, AASM\);\n\n {4}this\.aasm\(\(aasm\) => \{\n {4}\}\);\n/,
    );
  });

  it("creates model with aasm block for custom column_name", async () => {
    await t.runGenerator(["user", "state"]);
    await t.assertFile(
      "app/models/user.ts",
      /this\.aasm\(\{ column: "state" \}, \(aasm\) => \{\n {4}\}\);\n/,
    );
  });

  it("creates model with aasm block for namespaced model", async () => {
    await t.runGenerator(["Admin::User", "state"]);
    await t.assertFile(
      "app/models/admin/user.ts",
      /this\.aasm\(\{ column: "state" \}, \(aasm\) => \{\n {4}\}\);\n/,
    );
  });

  it("creates migration for model with aasm_column", async () => {
    await t.runGenerator(["post"]);
    await t.assertMigration(
      "db/migrate/aasm_create_posts.ts",
      /createTable\("posts", async \(t\) => \{\n {6}await t\.string\("aasm_state"\);\n/,
    );
  });

  it("add aasm_column in existing model", async () => {
    await t.runGenerator(["job"]);
    await t.assertFile("app/models/job.ts");
    await t.runGenerator(["job"]);
    await t.assertMigration("db/migrate/add_aasm_state_to_jobs.ts");
  });

  it("add custom aasm_column in existing model", async () => {
    await t.runGenerator(["job"]);
    await t.runGenerator(["job", "state"]);
    await t.assertMigration("db/migrate/add_state_to_jobs.ts");
  });

  it("dont add column if column is already exists", async () => {
    expect(await t.runGenerator(["work", "status"])).toContain("Both model and column exists");
    await t.assertNoMigration("db/migrate/add_status_to_jobs.ts");
  });
});
