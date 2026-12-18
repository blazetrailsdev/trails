import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { include } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import type { Generation } from "../../support/isolation/abstract-unit.js";
import "../../support/isolation/abstract-unit.js";
import { TRAILS_FRAMEWORK_ROOT } from "../../support/isolation/paths.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface ActiveStorageEngineTest extends Generation {}
class ActiveStorageEngineTest extends TestCase {}
include(ActiveStorageEngineTest, Isolation);

const MISSING_GEM_WARNING =
  'Generating image variants require the image_processing gem. Please add `gem "image_processing", "~> 1.2"` to your Gemfile';

const PUTS_VARIANT_TRANSFORMER = `const { rbModName } = await import("@blazetrails/ruby-compat/object");
const transformer = ActiveStorage.variantTransformer;
console.log(transformer == null ? "" : rbModName(transformer));`;

describe("ApplicationTests::ActiveStorageEngineTest", { timeout: 120_000 }, () => {
  let t: ActiveStorageEngineTest;

  beforeEach(async () => {
    t = new ActiveStorageEngineTest("test");
    await t.buildApp();

    const manifest = JSON.parse(await File.readAsync(await t.appPath("package.json"))) as {
      dependencies: Record<string, string>;
    };
    delete manifest.dependencies["@blazetrails/image-processing"];
    await t.appFile("package.json", `${JSON.stringify(manifest, null, 2)}\n`);

    const development = await t.appPath("config/environments/development.ts");
    await t.appFile(
      "config/environments/development.ts",
      `import { Logger } from "@blazetrails/activesupport";
import { STDOUT } from "@blazetrails/ruby-compat/io";
${await File.readAsync(development)}`,
    );
    await t.addToEnvConfig("development", "this.config.activeStorage.logger = new Logger(STDOUT);");

    await t.appFile(
      "config/boot.ts",
      `import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
setEnv("BUNDLE_GEMFILE", ${JSON.stringify(await t.appPath("package.json"))});
import "@blazetrails/trailties/all";
`,
    );
  });

  afterEach(() => t.teardownApp());

  async function runCommand(cmd: string): Promise<string> {
    return t.trails("runner", cmd);
  }

  it("default transformer missing gem warning", async () => {
    const output = await runCommand(PUTS_VARIANT_TRANSFORMER);

    expect(output).toContain(MISSING_GEM_WARNING);
  });

  it("default transformer with gem no warning", async () => {
    const manifest = JSON.parse(await File.readAsync(await t.appPath("package.json"))) as {
      dependencies: Record<string, string>;
    };
    manifest.dependencies["@blazetrails/image-processing"] = "~1.2";
    await t.appFile("package.json", `${JSON.stringify(manifest, null, 2)}\n`);

    const output = await runCommand(PUTS_VARIANT_TRANSFORMER);

    expect(output).not.toContain(MISSING_GEM_WARNING);
    expect(output).toContain("ActiveStorage::Transformers::Vips");
  });

  it("disabled transformer missing gem no warning", async () => {
    await t.addToConfig('this.config.activeStorage.variantProcessor = "disabled";');

    const output = await runCommand(PUTS_VARIANT_TRANSFORMER);

    expect(output).not.toContain(MISSING_GEM_WARNING);
    expect(output).toContain("ActiveStorage::Transformers::NullTransformer");
  });

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "A framework package is not stubbed per app (`add_gem_stub`)".
  it.skip("mini magick transformer raises at boot with unsecurable mini magick", async () => {
    await t.addToConfig('this.config.activeStorage.variantProcessor = "mini_magick";');

    const output = await runCommand("console.log('booted');");

    expect(output).not.toContain("booted");
    expect(output).toContain("requires mini_magick 5.1 or later");
  });

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "A framework package is not stubbed per app (`add_gem_stub`)".
  it.skip("vips transformer boots with unsecurable mini magick", async () => {
    await t.addToConfig('this.config.activeStorage.variantProcessor = "vips";');

    const output = await runCommand("console.log('booted');");

    expect(output).toContain("booted");
  });

  it("image magick policy is applied after an initializer replaces mini magick cli env", async () => {
    const manifest = JSON.parse(await File.readAsync(await t.appPath("package.json"))) as {
      dependencies: Record<string, string>;
    };
    manifest.dependencies["@blazetrails/mini-magick"] = "~5.1";
    await t.appFile("package.json", `${JSON.stringify(manifest, null, 2)}\n`);
    await FileUtils.lnSfAsync(
      File.join(TRAILS_FRAMEWORK_ROOT, "packages/mini-magick"),
      await t.appPath("node_modules/@blazetrails/mini-magick"),
    );
    await t.appFile(
      "config/initializers/mini-magick.ts",
      `import { MiniMagick } from "@blazetrails/mini-magick";
MiniMagick.cliEnv = { OMP_NUM_THREADS: "1" };
`,
    );

    const output = await runCommand(
      `const { rbInspect } = await import("@blazetrails/ruby-compat/object");
console.log(rbInspect(MiniMagick.cliEnv));
console.log(ActiveStorage.ImageMagick.POLICY_DIRECTORY);`,
    );
    const [cliEnv, policyDirectory] = output
      .trimEnd()
      .split("\n")
      .slice(-2)
      .map((line) => line.trimEnd());

    expect(cliEnv).toEqual(
      rbInspect({ OMP_NUM_THREADS: "1", MAGICK_CONFIGURE_PATH: policyDirectory }),
    );
  });
});
