import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as ts from "typescript-5";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const output = vi.hoisted(() => ({ dir: "" }));
vi.mock("../../lib/api-compare/config.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api-compare/config.js")>()),
  get OUTPUT_DIR() {
    return output.dir;
  },
}));

import { main } from "../../lib/api-compare/compare.js";
import { extractFromProgram } from "../../lib/api-compare/extract-ts-api.js";

const PKG = "connection-pool";
const argv = process.argv;

function missing(
  files: Record<string, string>,
  reportFile = "api-comparison.json",
): Record<string, string[]> {
  const src = path.join(output.dir, "src");
  fs.mkdirSync(src);
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(src, name), text);
  const program = ts.createProgram(
    Object.keys(files).map((name) => path.join(src, name)),
    { noLib: true, module: ts.ModuleKind.NodeNext, target: ts.ScriptTarget.Latest },
  );
  const write = (name: string, packages: unknown) =>
    fs.writeFileSync(path.join(output.dir, name), JSON.stringify({ packages }));
  const singleton = (name: string, file: string) => ({
    name,
    visibility: "public",
    params: [],
    file,
    isStatic: true,
  });
  write("rails-api.json", {
    [PKG]: {
      classes: {},
      modules: {
        Widget: {
          name: "Widget",
          fqn: "Widget",
          file: "widget.rb",
          includes: [],
          extends: [],
          instanceMethods: [],
          classMethods: [
            singleton("wax_all", "widget.rb"),
            singleton("polish_all", "widget_extras.rb"),
          ],
        },
      },
    },
  });
  write("ts-api.json", { [PKG]: extractFromProgram(program, src) });
  main();
  const report = JSON.parse(fs.readFileSync(path.join(output.dir, reportFile), "utf-8")) as {
    results: { files: { rubyFile: string; missingMethods: { rubyName: string }[] }[] }[];
  };
  return Object.fromEntries(
    report.results
      .flatMap((r) => r.files)
      .map((f) => [f.rubyFile, f.missingMethods.map((m) => m.rubyName)]),
  );
}

describe("compare.ts over a module reopened in a second file", () => {
  beforeEach(() => {
    output.dir = fs.mkdtempSync(path.join(os.tmpdir(), "compare-module-singleton-"));
    process.argv = ["node", "compare-under-test", "--package", PKG];
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    process.argv = argv;
    vi.restoreAllMocks();
    fs.rmSync(output.dir, { recursive: true, force: true });
  });

  const widget = (literal: string) => `
    interface WidgetSingleton { waxAll(): void; polishAll(): void }
    export const Widget = ${literal} as unknown as WidgetSingleton;
    Object.defineProperty(Widget, "waxAll", { value: (): void => {} });
  `;
  const extras = `
    import { Widget } from "./widget.js";
    Object.defineProperty(Widget, "polishAll", { value: (): void => {} });
  `;

  it("credits a singleton to the file that defines it", () => {
    expect(
      missing({ "widget.ts": widget("{ isShiny() {} }"), "widget-extras.ts": extras }),
    ).toEqual({ "widget.rb": [], "widget_extras.rb": [] });
  });

  it("credits a singleton of an empty module defined in the second file", () => {
    expect(
      missing({
        "widget.ts": `export const Widget = {} as { polishAll(): void };`,
        "widget-extras.ts": extras,
      })["widget_extras.rb"],
    ).toEqual([]);
  });

  it("credits a singleton of an empty module defined in the module's own file", () => {
    expect(missing({ "widget.ts": widget("{}"), "widget-extras.ts": extras })).toEqual({
      "widget.rb": [],
      "widget_extras.rb": [],
    });
  });

  it("credits a singleton that shares its name with a helper its file does not export", () => {
    process.argv.push("--public-only");
    expect(
      missing(
        {
          "widget.ts": widget("{ isShiny() {} }"),
          "widget-extras.ts": `
          import { Widget } from "./widget.js";
          function polishAll(this: unknown): void {}
          Object.defineProperty(Widget, "polishAll", {
            value: function (this: unknown): void {
              polishAll.call(this);
            },
          });
        `,
        },
        "api-comparison-public-only.json",
      ),
    ).toEqual({ "widget.rb": [], "widget_extras.rb": [] });
  });

  it("reports a singleton that is declared and never defined as missing", () => {
    expect(
      missing({ "widget.ts": widget("{ isShiny() {} }"), "widget-extras.ts": `export {};` }),
    ).toEqual({ "widget.rb": [], "widget_extras.rb": ["polish_all"] });
  });
});
