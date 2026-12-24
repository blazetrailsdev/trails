import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { StrongMigrations } from "@blazetrails/strong-migrations";
import { Application, Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/generators";
import "@blazetrails/trailties/trailties/active-record";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { InstallGenerator } from "../../lib/generators/strong-migrations/install-generator.js";
import { typeCheck } from "../support/type-check.js";

class InstallGeneratorApp extends Application {}
class InstallGeneratorTest extends TestCase {}
InstallGeneratorTest.tests(InstallGenerator);
InstallGeneratorTest.destination(File.expandPath("../../tmp/install", import.meta.dirname));
registerSpecType(/^StrongMigrations::Generators::InstallGenerator$/, InstallGeneratorTest);

const INITIALIZER = "config/initializers/strong-migrations.ts";
const IMPORT = 'import "@blazetrails/strong-migrations/trailtie.js";\n';
const { adapter } = InstallGenerator.prototype;
let t: TestCase;

describe("StrongMigrations::Generators::InstallGenerator", () => {
  beforeEach(async (context) => {
    t = context.testCase as TestCase;
    Trails.application = InstallGeneratorApp.instance();
    await Trails.application.loadGenerators();
    t.prepareDestination();
    File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
  });

  afterAll(() => {
    InstallGenerator.prototype.adapter = adapter;
    FileUtils.rmRf(t.destinationRoot);
  });

  async function initializer(name: string): Promise<string> {
    InstallGenerator.prototype.adapter = () => name;
    await t.runGenerator();
    return File.read(File.join(t.destinationRoot, INITIALIZER));
  }

  it("writes the PostgreSQL settings", async () => {
    const content = await initializer("postgresql");
    expect(content).toMatch(/^StrongMigrations\.startAfter = \d{14};$/m);
    expect(content).toContain('// StrongMigrations.targetVersion = "19";');
    expect(content).toContain("If you use PgBouncer in transaction mode, delete these lines");
    expect(content).toContain("// StrongMigrations.removeInvalidIndexes = true;");
    expect(content).toContain("// StrongMigrations.safeByDefault = true;");
  });

  it.for(["mysql2", "trilogy"])("writes the MySQL settings for %s", async (name) => {
    const content = await initializer(name);
    expect(content).toContain('// StrongMigrations.targetVersion = "9.7";');
    expect(content).not.toMatch(/PgBouncer|removeInvalidIndexes|safeByDefault/);
    expect(content.endsWith("// });\n")).toBe(true);
  });

  it("writes code that type-checks, commented examples included, and that runs", async () => {
    const content = await initializer("postgresql");
    const uncommented = content.replace(/^\/\/ (StrongMigrations|\}| {2})/gm, "$1");
    expect(uncommented).toContain('\n    this.stopBang("No more indexes on the users table");');
    expect(typeCheck({ content, uncommented, control: "const x: string = 1;" })).toMatch(
      /^control\.ts.*\n$/,
    );

    const { startAfter, lockTimeout, statementTimeout, autoAnalyze, checks } = StrongMigrations;
    const { targetVersion, removeInvalidIndexes, safeByDefault } = StrongMigrations;
    StrongMigrations.checks = [];
    const file = File.join(t.destinationRoot, "uncommented.ts");
    File.write(file, uncommented);
    try {
      await import(file);
      expect(Number(StrongMigrations.lockTimeout)).toBe(10);
      expect(Number(StrongMigrations.statementTimeout)).toBe(3600);
      expect(StrongMigrations.safeByDefault).toBe(true);
      const stopped: string[] = [];
      const migration = { stopBang: (message: string) => stopped.push(message) } as never;
      for (const args of [
        ["users", "name"],
        ["orders", "name"],
      ]) {
        await StrongMigrations.checks[0].call(migration, "addIndex", args);
      }
      expect(stopped).toEqual(["No more indexes on the users table"]);
    } finally {
      Object.assign(StrongMigrations, { startAfter, lockTimeout, statementTimeout, autoAnalyze });
      Object.assign(StrongMigrations, { targetVersion, removeInvalidIndexes, safeByDefault });
      StrongMigrations.checks = checks;
    }
  });

  it("adds the trailtie import to config/application.ts once", async () => {
    const application = File.join(t.destinationRoot, "config/application.ts");
    FileUtils.mkdirP(File.dirname(application));
    const line = 'import { Trails } from "@blazetrails/trailties";\n';
    File.write(application, `import "./boot.ts";\n\n${line}\nexport {};\n`);
    await initializer("postgresql");
    await t.runGenerator(["--force"]);
    expect(File.read(application)).toBe(`import "./boot.ts";\n\n${line}${IMPORT}\nexport {};\n`);
  });

  it("says which import to add when it cannot add it", async () => {
    InstallGenerator.prototype.adapter = () => "postgresql";
    expect(await t.runGenerator()).toContain(
      `Add this line to config/application.ts:\n\n  ${IMPORT.trimEnd()}`,
    );
  });
});
