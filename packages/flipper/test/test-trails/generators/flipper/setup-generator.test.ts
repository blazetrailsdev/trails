import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { constSet } from "@blazetrails/ruby-compat/include";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Application, Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/generators";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import "@blazetrails/trailties/trailties/active-record";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActiveRecord } from "../../../../lib/adapters/active-record.js";
import { Flipper } from "../../../../lib/flipper.js";
import { SetupGenerator } from "../../../../lib/generators/flipper/setup-generator.js";

const ROOT = File.expandPath("../../../../tmp/setup-generator", import.meta.dirname);

class FlipperGeneratorApp extends Application {}
class SetupGeneratorTest extends TestCase {}
SetupGeneratorTest.tests(SetupGenerator);
SetupGeneratorTest.destination(ROOT);
registerSpecType(/^SetupGeneratorTest$/, SetupGeneratorTest);

const removeActiveRecordConst = () => Reflect.deleteProperty(Flipper.Adapters, "ActiveRecord");
removeActiveRecordConst();

let t: TestCase;

describe("SetupGeneratorTest", () => {
  beforeEach(async (context) => {
    t = context.testCase as TestCase;
    Trails.application = FlipperGeneratorApp.instance();
    await Trails.application.loadGenerators();
    t.prepareDestination();
    File.write(`${ROOT}/tsconfig.json`, "{}");
  });

  afterEach(() => t.rmRf(ROOT));

  it("invokes flipper:active_record generator if ActiveRecord adapter defined", async () => {
    try {
      constSet(Flipper.Adapters, "ActiveRecord", ActiveRecord);
      const output = await t.runGenerator();
      await t.assertMigration("db/migrate/create_flipper_tables.ts");
      expect(output).toMatch(/bin\/trails db:migrate\n {2}pnpm exec flipper cloud migrate/);
    } finally {
      removeActiveRecordConst();
    }
  });

  it("generates an initializer and points to Flipper Cloud", async () => {
    const output = await t.runGenerator();
    expect(output).toMatch(/flipper cloud migrate/);
    expect(output).not.toMatch(/db:migrate/);
    await t.assertFile("config/initializers/flipper.ts", (content) => {
      expect(content).toMatch(/Flipper\.configure/);
      expect(content).toMatch(/FLIPPER_CLOUD_TOKEN/);
      expect(content).toMatch(/flipper cloud migrate/);
    });
  });

  it("does not suggest Flipper Cloud when a token is provided", async () => {
    const output = await t.runGenerator(["--token", "abc123"]);
    expect(output).not.toMatch(/flipper cloud migrate/);
  });

  it("does not suggest Flipper Cloud when FLIPPER_CLOUD_TOKEN is already set", async () => {
    setEnv("FLIPPER_CLOUD_TOKEN", "abc123");
    try {
      const output = await t.runGenerator();
      expect(output).not.toMatch(/flipper cloud migrate/);
    } finally {
      setEnv("FLIPPER_CLOUD_TOKEN", null);
    }
  });

  it("does not suggest Flipper Cloud when destroying", async () => {
    await t.runGenerator();
    const output = await t.runGenerator([], { behavior: "revoke" });
    expect(output).not.toMatch(/flipper cloud migrate/);
  });

  it("does not invoke flipper:active_record generator if ActiveRecord adapter not defined", async () => {
    removeActiveRecordConst();

    await t.runGenerator();
    await t.assertNoMigration("db/migrate/create_flipper_tables.ts");
  });

  for (const file of [".env.development", ".env.local", ".env"]) {
    it(`configures Flipper Cloud token in ${file} if it exists`, async () => {
      File.write(`${ROOT}/${file}`, "");
      await t.runGenerator(["--token", "abc123"]);
      await t.assertFile(file, /^FLIPPER_CLOUD_TOKEN=abc123$/m);
    });
  }

  it("configures Flipper Cloud token in .env.development before .env", async () => {
    File.write(`${ROOT}/.env.development`, "");
    File.write(`${ROOT}/.env`, "");

    await t.runGenerator(["--token", "abc123"]);
    await t.assertFile(".env.development", /^FLIPPER_CLOUD_TOKEN=abc123$/m);
    await t.assertFile(".env", "");
  });

  it("does not write to .env if no token provided", async () => {
    File.write(`${ROOT}/.env`, "");
    await t.runGenerator();
    await t.assertFile(".env", "");
  });

  it("configures Flipper Cloud token in config/credentials.yml.enc if credentials.yml.enc exist", async () => {
    await Dir.chdir(ROOT, async () => {
      FileUtils.mkdirP("config");
      setEnv("TRAILS_MASTER_KEY", "a".repeat(32));
      try {
        Trails.application = class CredentialsApp extends Application {}.instance();
        await (await Trails.application.credentials()).write("");

        await t.runGenerator(["--token", "abc123"]);
        await t.assertFile("config/credentials.yml.enc");
        const expectedConfig = { flipper: { cloud_token: "abc123" } };
        const credentials = await Trails.application.encrypted("config/credentials.yml.enc");
        expect(await credentials.config()).toEqualRuby(expectedConfig);
      } finally {
        setEnv("TRAILS_MASTER_KEY", null);
      }
    });
  });
});
