import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generatedApp, type GeneratedApp } from "../support/generated-app.js";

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

  create(): void {
    this.redirectTo("/reviews", { notice: "Created" });
  }
}
`;

describe("a generated app rejects a promise nothing waits for", { timeout: 300_000 }, () => {
  let generated: GeneratedApp;
  let app: string;
  let run: GeneratedApp["run"];

  beforeAll(async () => {
    generated = await generatedApp("promises");
    ({ root: app, run } = generated);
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

  afterAll(() => generated.remove());

  it("lints a fresh scaffold clean and reports an unawaited and a misused promise", async () => {
    const [clean] = await run("node_modules/.bin/eslint", ".");
    expect(clean).toBe("");

    File.write(File.join(app, "app/controllers/reviews-controller.ts"), CONTROLLER);
    try {
      const [output, passed] = await run("node_modules/.bin/eslint", ".");
      expect(passed).toBe(false);
      expect(output).toMatch(/9:5 .*no-floating-promises/);
      expect(output).toMatch(/10:10 .*no-misused-promises/);
      expect(output).toMatch(/15:5 .*no-floating-promises/);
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
