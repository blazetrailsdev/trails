import { spawnSync } from "node:child_process";
import { buildViews } from "@blazetrails/trails-tsc";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { loadIseqEval } from "@blazetrails/ruby-compat/load";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { beforeAll, describe, expect, it } from "vitest";
import { ViewsGenerator } from "../../lib/generators/devise/views-generator.js";

const PACKAGE = File.expandPath("../..", import.meta.dirname);
const VIEW = "app/views/devise/registrations/edit.html.tse";

class ViewsGeneratorTest extends TestCase {}
ViewsGeneratorTest.tests(ViewsGenerator);

beforeAll(async () => {
  await loadIseqEval(
    File.expandPath("../../lib/generators/devise/views-generator.ts", import.meta.dirname),
  );
});

describe("the generated devise views", () => {
  it("type-check in an app that declares nothing for them", { timeout: 240_000 }, async () => {
    const app = Dir.mktmpdir("devise-views", FileUtils.mkdirP(File.join(PACKAGE, "tmp"))[0]);
    try {
      ViewsGeneratorTest.destination(app);
      const t = new ViewsGeneratorTest("generates");
      await t.runGenerator();
      expect(File.isExist(File.join(app, VIEW))).toBe(true);
      File.write(File.join(app, "package.json"), '{ "type": "module" }');
      FileUtils.mkdirP(File.join(app, "lib"));
      File.write(File.join(app, "lib/devise.ts"), 'import "@blazetrails/devise";\n');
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
      FileUtils.lnS(PACKAGE, File.join(app, "node_modules/@blazetrails/devise"));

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
      File.write(File.join(app, VIEW), `${view}<%= this.noSuchHelper %>\n`);
      expect(await typeErrors()).toMatch(/noSuchHelper/);
    } finally {
      FileUtils.rmRf(app);
    }
  });
});
