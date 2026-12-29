import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { describe, expect, it } from "vitest";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";
import { PluginHelpers } from "../support/plugin-helpers.js";

const CONTROLLER = `import { ApplicationController } from "./application-controller.ts";

export class ReviewsController extends ApplicationController {
  async authorize(): Promise<boolean> {
    return false;
  }

  async show(): Promise<void> {
    this.authorize();
    if (!this.authorize()) return;
    await this.render({ plain: "secret" });
  }
}
`;

describe("a generated plugin rejects a promise nothing waits for", { timeout: 300_000 }, () => {
  for (const args of [[], ["--mountable"]]) {
    it(`lints clean and reports both mistakes with ${args.join(" ") || "no options"}`, async () => {
      const root = Dir.mktmpdir("bukkits", File.join(TRAILS_FRAMEWORK_ROOT, "tmp"));
      try {
        await new PluginHelpers().withNewPlugin(`${root}/bukkits`, ...args, async () => {
          for (const name of ["eslint", "typescript-eslint", "@eslint/js", ".bin/eslint"]) {
            await FileUtils.mkdirPAsync(File.dirname(`node_modules/${name}`));
            await FileUtils.lnSfAsync(
              File.join(TRAILS_FRAMEWORK_ROOT, "node_modules", name),
              `node_modules/${name}`,
            );
          }
          const engine = args.length > 0;
          if (engine) await rbFBackquote("bin/trails g scaffold product_line title:string 2>&1");
          expect(File.isExist("app/controllers/bukkits/product-lines-controller.ts")).toBe(engine);
          expect(await rbFBackquote("node bin/eslint . 2>&1")).toBe("");

          const files = engine
            ? ["app/controllers/bukkits", "test/dummy/app/controllers"]
            : ["test/dummy/app/controllers"];
          for (const dir of files)
            await File.writeAsync(`${dir}/reviews-controller.ts`, CONTROLLER);
          for (const dir of ["lib", "test"]) {
            await File.writeAsync(
              `${dir}/reviews.ts`,
              CONTROLLER.replace(
                /^import .*\n/,
                "class ApplicationController {\n  async render(_options: object): Promise<void> {}\n}\n",
              )
                .replace("_options: object", "options: object")
                .replace(
                  "Promise<void> {}",
                  "Promise<void> {\n    await Promise.resolve(options);\n  }",
                ),
            );
          }
          const output = await rbFBackquote("node bin/eslint . 2>&1");
          expect(output.match(/no-floating-promises/g)).toHaveLength(files.length + 2);
          expect(output.match(/no-misused-promises/g)).toHaveLength(files.length + 2);
        });
      } finally {
        await FileUtils.rmRfAsync(root);
      }
    });
  }
});
