import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Open3 } from "@blazetrails/ruby-compat/open3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";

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

describe("a generated app rejects a promise nothing waits for", { timeout: 300_000 }, () => {
  let base: string;
  let app: string;

  async function run(...command: string[]): Promise<[string, boolean]> {
    const [stdout, stderr, status] = await Open3.capture3(command[0], ...command.slice(1), {
      chdir: app,
    });
    return [`${stdout}${stderr}`, status.isSuccess() === true];
  }

  beforeAll(async () => {
    base = Dir.mktmpdir("promises", File.join(TRAILS_FRAMEWORK_ROOT, "tmp"));
    app = File.join(base, "blog");
    const trails = File.join(TRAILS_FRAMEWORK_ROOT, "packages/trailties/bin/trails.js");
    const [output, , created] = await Open3.capture3(
      "node",
      trails,
      "new",
      "blog",
      "--skip-install",
      "--skip-git",
      { chdir: base },
    );
    expect(created.isSuccess(), String(output)).toBe(true);

    const modules = File.join(app, "node_modules");
    const root = File.join(TRAILS_FRAMEWORK_ROOT, "node_modules");
    for (const dir of ["@blazetrails", "@eslint", ".bin"]) {
      FileUtils.mkdirP(File.join(modules, dir));
    }
    for (const dir of await Dir.globAsync(File.join(TRAILS_FRAMEWORK_ROOT, "packages/*"))) {
      FileUtils.lnS(dir, File.join(modules, "@blazetrails", File.basename(dir)));
    }
    for (const [name, target] of [
      ...["eslint", "prettier", "eslint-config-prettier", "typescript-eslint"].map((n) => [n, n]),
      ...["vite", "vitest", "@types", "@eslint/js", ".bin/eslint", ".bin/prettier"].map((n) => [
        n,
        n,
      ]),
      ["typescript", "typescript-6"],
      [".bin/trails", "../packages/trailties/bin/trails.js"],
    ]) {
      FileUtils.lnS(File.join(root, target), File.join(modules, name));
    }
    const [scaffold, scaffolded] = await run(
      "node",
      "bin/trails",
      "generate",
      "scaffold",
      "post",
      "title:string",
    );
    expect(scaffolded, scaffold).toBe(true);
    const [migrate, migrated] = await run("node", "bin/trails", "db:migrate");
    expect(migrated, migrate).toBe(true);
  }, 120_000);

  afterAll(() => FileUtils.rmRf(base));

  it("lints a fresh scaffold clean and reports an unawaited and a misused promise", async () => {
    const [clean] = await run("node_modules/.bin/eslint", ".");
    expect(clean).toBe("");

    File.write(File.join(app, "app/controllers/reviews-controller.ts"), CONTROLLER);
    try {
      const [output, passed] = await run("node_modules/.bin/eslint", ".");
      expect(passed).toBe(false);
      expect(output).toMatch(/9:5 .*no-floating-promises/);
      expect(output).toMatch(/10:10 .*no-misused-promises/);
    } finally {
      FileUtils.rm(File.join(app, "app/controllers/reviews-controller.ts"));
    }
  });

  it("fails its build script on a promise used as a condition in a view", async () => {
    const [clean, built] = await run("npm", "run", "build");
    expect(built, clean).toBe(true);

    File.write(
      File.join(app, "app/helpers/reviews-helper.ts"),
      "export const ReviewsHelper = {\n  async isEditable(): Promise<boolean> {\n    return false;\n  },\n};\n",
    );
    File.write(
      File.join(app, "app/views/posts/show.html.tse"),
      "<p>\n  <% if (!isEditable()) { %>You may not edit this.<% } %>\n</p>\n",
    );
    const [output, passed] = await run("npm", "run", "build");
    expect(passed).toBe(false);
    expect(output).toMatch(/app\/views\/posts\/show\.html\.tse.*2.*TS2801/);

    const [unchecked, skipped] = await run("node", "bin/trails", "build", "--no-check");
    expect(skipped, unchecked).toBe(true);
  });
});
