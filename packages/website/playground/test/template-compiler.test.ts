import { afterEach, describe, expect, it } from "vitest";
import { Base } from "@blazetrails/actionview/base.js";
import { Template, setTemplateCompiler } from "@blazetrails/actionview/template.js";
import { TemplateError } from "@blazetrails/actionview/template/error.js";
import { TSE } from "@blazetrails/actionview/template/handlers/tse.js";
import { installTemplateCompiler } from "@blazetrails/browser-runtime/template-compiler.ts";

describe("installTemplateCompiler", () => {
  let previous: Parameters<typeof setTemplateCompiler>[0] | null = null;

  afterEach(() => {
    if (previous) setTemplateCompiler(previous);
  });

  it("reports the template line a rendering error was raised on", async () => {
    previous = setTemplateCompiler(async () => ({ default: () => "" }));
    installTemplateCompiler((js) => `data:text/javascript,${encodeURIComponent(js)}`);
    const source =
      "<h1>Trail</h1>\n<p>\n  <%= 1 + 1 %>\n  <%= (null as unknown as { name: string }).name %>\n</p>\n";
    const template = new Template(source, "/app/views/trails/show.html.tse", new TSE(), {
      locals: [],
      format: ":html",
    });
    const view = new (Base.withEmptyTemplateCache())(null, {}, null);
    const raised = await template.render(view, {}).then(
      () => null,
      (e: unknown) => e,
    );
    expect(raised).toBeInstanceOf(TemplateError);
    expect((raised as TemplateError).lineNumber()).toBe("4");
    expect((raised as TemplateError).sourceExtract()).toContain(
      "4:   <%= (null as unknown as { name: string }).name %>",
    );
  });
});
