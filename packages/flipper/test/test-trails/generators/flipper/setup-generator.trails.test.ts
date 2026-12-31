import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Application, Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/generators";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  generatedApp,
  type GeneratedApp,
} from "../../../../../trailties/test/support/generated-app.js";

import "../../../../lib/flipper.js";
import { SetupGenerator } from "../../../../lib/generators/flipper/setup-generator.js";

class SetupGeneratorTrailsApp extends Application {}
class SetupGeneratorTrailsTest extends TestCase {}
SetupGeneratorTrailsTest.tests(SetupGenerator);
SetupGeneratorTrailsTest.destination(
  File.expandPath("../../../../tmp/setup-generator-trails", import.meta.dirname),
);
registerSpecType(/^SetupGeneratorTrailsTest$/, SetupGeneratorTrailsTest);

describe("SetupGeneratorTrailsTest", () => {
  let t: TestCase;

  beforeEach(async (context) => {
    t = context.testCase as TestCase;
    Trails.application = SetupGeneratorTrailsApp.instance();
    await Trails.application.loadGenerators();
    t.prepareDestination();
  });

  afterEach(() => t.rmRf(t.destinationRoot));

  it("removes the token from the first dotenv file that holds it", async () => {
    File.write(File.join(t.destinationRoot, ".env"), "A=1\n");
    await t.runGenerator(["--token", "abc123"]);
    await t.assertFile(".env", /^FLIPPER_CLOUD_TOKEN=abc123$/m);

    File.write(File.join(t.destinationRoot, ".env.development"), "B=1\n");
    await t.runGenerator(["--token", "abc123"], { behavior: "revoke" });
    await t.assertFile(".env.development", "B=1\n");
    await t.assertFile(".env", "A=1\n");
  });

  it("reports that it appends the token to the credentials", async () => {
    await Dir.chdir(t.destinationRoot, async () => {
      FileUtils.mkdirP("config");
      setEnv("TRAILS_MASTER_KEY", "a".repeat(32));
      try {
        Trails.application = class CredentialsStatusApp extends Application {}.instance();
        await (await Trails.application.credentials()).write("");
        expect(await t.runGenerator(["--token", "abc123"])).toMatch(
          /append {2}config\/credentials\.yml\.enc/,
        );
      } finally {
        setEnv("TRAILS_MASTER_KEY", null);
      }
    });
  });
});

describe("flipper:setup in a generated app", { timeout: 300_000 }, () => {
  let app: GeneratedApp;

  const succeed = async (...command: string[]): Promise<string> => {
    const [output, passed] = await app.run(...command);
    expect(passed, output).toBe(true);
    return output;
  };
  const trails = (...args: string[]) => succeed("node", "bin/trails", ...args);

  beforeAll(async () => {
    app = await generatedApp("flipper");
    const manifest = File.join(app.root, "package.json");
    const json = JSON.parse(File.read(manifest)) as { dependencies: Record<string, string> };
    json.dependencies["@blazetrails/flipper"] = "*";
    File.write(manifest, JSON.stringify(json));
  }, 180_000);

  afterAll(() => app.remove());

  it("stores flags in the database once it is migrated", async () => {
    expect(await trails("generate", "flipper:setup")).toMatch(
      /bin\/trails db:migrate\n {2}pnpm exec flipper cloud migrate/,
    );
    const initializer = File.join(app.root, "config/initializers/flipper.ts");
    const source = File.read(initializer);
    expect(source).toContain('import "@blazetrails/flipper/adapters/active-record";\n');
    File.write(
      initializer,
      source.replaceAll(/\/\/ (?=this\.config\.flipper\.(?!instrumenter))/g, ""),
    );
    File.write(
      File.join(app.root, "tsconfig.flipper.json"),
      JSON.stringify({
        extends: "./tsconfig.json",
        compilerOptions: { noEmit: true },
        include: [],
        files: ["config/initializers/flipper.ts"],
      }),
    );
    await succeed("node", "node_modules/typescript/bin/tsc", "-p", "tsconfig.flipper.json");
    await trails("db:migrate");

    const script = 'import { Flipper } from "@blazetrails/flipper";\n';
    File.write(File.join(app.root, "enable.ts"), `${script}await Flipper.enable("search");\n`);
    File.write(
      File.join(app.root, "check.ts"),
      `${script}console.log("flags:", await Flipper.isEnabled("search"), await Flipper.isEnabled("other"));\n`,
    );
    await trails("runner", "enable.ts");
    expect(await trails("runner", "check.ts")).toMatch(/flags: true false/);
  });
});
