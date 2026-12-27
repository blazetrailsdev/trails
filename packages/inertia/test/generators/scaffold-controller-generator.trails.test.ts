import "../test-helper.js";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import ts from "typescript-5";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ControllerGenerator } from "../../lib/generators/inertia/controller/controller-generator.js";
import { ScaffoldControllerGenerator } from "../../lib/generators/inertia/scaffold-controller/scaffold-controller-generator.js";
import { ScaffoldGenerator as Plain } from "../../lib/generators/inertia-templates/scaffold/scaffold-generator.js";
import { ScaffoldGenerator as Tailwind } from "../../lib/generators/inertia-tw-templates/scaffold/scaffold-generator.js";

const ATTRIBUTES = [
  "title:string",
  "body:text",
  "views:integer",
  "published:boolean",
  "password:digest",
  "cover:attachment",
  "photos:attachments",
];

const syntaxErrors = (name: string, source: string) =>
  (ts.transpileModule(source, { fileName: name, reportDiagnostics: true }).diagnostics ?? []).map(
    (d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"),
  );

describe("Inertia generators", () => {
  let destinationRoot: string;

  beforeEach(() => {
    destinationRoot = Dir.mktmpdir();
    File.write(File.join(destinationRoot, "tsconfig.json"), "{}");
    FileUtils.mkdirP(File.join(destinationRoot, "config"));
    File.write(
      File.join(destinationRoot, "config/routes.ts"),
      "Trails.application.routes().draw(function () {\n});\n",
    );
  });

  afterEach(() => {
    FileUtils.rmRf(destinationRoot);
  });

  const read = (name: string) => File.read(File.join(destinationRoot, name));

  it("generates a controller whose actions render their page", async () => {
    await capture("stdout", () =>
      ControllerGenerator.start(
        ["Pages", "home", "--no-inertia-templates", "--no-test-framework", "--no-helper"],
        { destinationRoot },
      ),
    );
    const source = read("app/controllers/pages-controller.ts");
    expect(source).toContain("await this.render({ inertia: true });");
    expect(syntaxErrors("pages-controller.ts", source)).toEqual([]);
  });

  for (const attributes of [["title:string"], ATTRIBUTES, []]) {
    it(`generates a scaffold controller for ${attributes.length} attributes`, async () => {
      await capture("stdout", () =>
        ScaffoldControllerGenerator.start(
          [
            "Admin::BlogPost",
            ...attributes,
            "--orm=active-record",
            "--no-inertia-templates",
            "--no-resource-route",
            "--no-test-framework",
            "--no-helper",
          ],
          { destinationRoot },
        ),
      );
      const source = read("app/controllers/admin/blog-posts-controller.ts");
      expect(syntaxErrors("blog-posts-controller.ts", source)).toEqual([]);
      expect(source).toMatchSnapshot();
    });
  }

  for (const [name, generator] of [
    ["inertia_templates", Plain],
    ["inertia_tw_templates", Tailwind],
  ] as const) {
    for (const flag of ["--typescript", "--no-typescript"]) {
      it(`${name} generates pages that parse with ${flag}`, async () => {
        for (const framework of ["react", "vue", "svelte"]) {
          await capture("stdout", () =>
            generator.start(
              ["BlogPost", ...ATTRIBUTES, `--frontend-framework=${framework}`, flag, "--force"],
              { destinationRoot },
            ),
          );
        }
        const files = Dir.glob(File.join(destinationRoot, "app/frontend/pages/blog_posts/*"));
        expect(files.length).toBeGreaterThan(17);
        for (const file of files) {
          const source = File.read(file);
          expect(source).not.toMatch(/<%|%>|undefined|\[object/);
        }
        expect(
          files
            .filter((file) => /\.[jt]sx?$/.test(file))
            .flatMap((file) => syntaxErrors(file, File.read(file))),
        ).toEqual([]);
      });
    }
  }
});
