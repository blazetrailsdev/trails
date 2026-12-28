import { spawnSync } from "node:child_process";
import { buildViews } from "@blazetrails/trails-tsc";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { describe, expect, it } from "vitest";
import { InstallGenerator } from "../../lib/generators/devise/passwordless/install-generator.js";

const PACKAGE = File.expandPath("../..", import.meta.dirname);
const VIEW = "app/views/devise/mailer/magic-link.html.tse";

class InstallGeneratorTest extends TestCase {}
InstallGeneratorTest.tests(InstallGenerator);

describe("the generated magic link view", () => {
  it("type-checks in an app that declares nothing for it", { timeout: 120_000 }, async () => {
    const app = Dir.mktmpdir("magic-link", FileUtils.mkdirP(File.join(PACKAGE, "tmp"))[0]);
    try {
      InstallGeneratorTest.destination(app);
      FileUtils.mkdirP(File.join(app, "config/initializers"));
      File.write(
        File.join(app, "config/initializers/devise.ts"),
        "Devise.setup((config) => {\n});\n",
      );
      const t = new InstallGeneratorTest("generates");
      await t.runGenerator();
      expect(File.isExist(File.join(app, VIEW))).toBe(true);
      File.write(File.join(app, "package.json"), '{ "type": "module" }');
      FileUtils.mkdirP(File.join(app, "lib"));
      File.write(File.join(app, "lib/devise.ts"), 'import "@blazetrails/devise-passwordless";\n');
      File.write(
        File.join(app, "tsconfig.json"),
        JSON.stringify({
          compilerOptions: {
            target: "ES2022",
            lib: ["ES2022", "ESNext.Temporal"],
            module: "Node16",
            strict: true,
            noEmit: true,
            skipLibCheck: true,
            allowArbitraryExtensions: true,
            rewriteRelativeImportExtensions: true,
            types: ["node"],
          },
          include: ["lib", ".trails/**/*"],
        }),
      );
      FileUtils.mkdirP(File.join(app, "node_modules/@blazetrails"));
      FileUtils.lnS(PACKAGE, File.join(app, "node_modules/@blazetrails/devise-passwordless"));

      const typeErrors = async () => {
        await buildViews({ cwd: app, types: true });
        const tsc = spawnSync("pnpm", ["exec", "tsc", "-p", app, "--pretty", "false"], {
          cwd: PACKAGE,
          encoding: "utf8",
        });
        return tsc.stdout;
      };
      expect(await typeErrors()).toBe("");

      const view = File.read(File.join(app, VIEW));
      File.write(File.join(app, VIEW), `${view}<%= this.noSuchAssign %>\n`);
      expect(await typeErrors()).toMatch(/noSuchAssign/);
    } finally {
      FileUtils.rmRf(app);
    }
  });
});
