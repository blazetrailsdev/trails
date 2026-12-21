import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { include } from "@blazetrails/ruby-compat/include";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface AuthenticationTest extends Generation {}
class AuthenticationTest extends TestCase {}
include(AuthenticationTest, Isolation);

describe("generated authentication", { timeout: 300_000 }, () => {
  let t: AuthenticationTest;

  beforeEach(async () => {
    t = new AuthenticationTest("test");
    await t.buildApp();
  });

  afterEach(() => t.teardownApp());

  it("passes its generated controller and model tests", async () => {
    const path = await t.appPath("package.json");
    const manifest = JSON.parse(await File.readAsync(path));
    (manifest.dependencies ??= {})["@blazetrails/bcrypt"] = "workspace:*";
    await t.appFile("package.json", JSON.stringify(manifest, null, 2));

    await FileUtils.mkdirPAsync(await t.appPath("node_modules/@blazetrails"));
    await FileUtils.lnSfAsync(
      File.join(TRAILS_FRAMEWORK_ROOT, "packages/bcrypt"),
      await t.appPath("node_modules/@blazetrails/bcrypt"),
    );
    const application = await File.readAsync(await t.appPath("config/application.ts"));
    await t.appFile(
      "config/application.ts",
      application.replace(/^export class /m, "await Bundler.require(...Trails.groups());\n\n$&"),
    );
    await t.trails("generate", "authentication");
    await t.trails("generate", "controller", "pages", "home", "--skip-test-framework");
    await t.appFile(
      "config/routes.ts",
      (await File.readAsync(await t.appPath("config/routes.ts"))).replace(
        /\.draw\(function \(\) \{/,
        '$&\n  this.root("pages#home");',
      ),
    );
    await t.trails("db:migrate");

    const output = await t.trails("test", "test/controllers", "test/models", {
      allowFailure: true,
    });

    expect(output).toMatch(/\b12 runs, 34 assertions, 0 failures, 0 errors, 0 skips/);
  });
});
