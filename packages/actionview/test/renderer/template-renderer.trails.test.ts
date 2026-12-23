import { afterEach, describe, expect, it, vi } from "vitest";
import { htmlSafe } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat";
import { TemplateRenderer } from "../../lib/renderer/template-renderer.js";
import { LookupContext } from "../../lib/lookup-context.js";
import { MissingTemplate } from "../../lib/template/error.js";
import type { RenderableTemplate, ViewContext } from "../../lib/renderer/abstract-renderer.js";

const ctx = { viewRenderer: { cacheHits: {} } } as ViewContext;

function fakeTemplate(body: string): RenderableTemplate {
  return { identifier: "fake", format: ":html", render: vi.fn().mockReturnValue(body) };
}

describe("TemplateRenderer raises", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("raises ArgumentError for an absolute layout path", async () => {
    const lc = new LookupContext();
    vi.spyOn(lc, "findTemplate").mockReturnValueOnce(fakeTemplate("content"));
    const renderer = new TemplateRenderer(lc);
    const e = await (async () =>
      renderer.render(ctx, { template: "posts/show", layout: "/layouts/application" }))().catch(
      (err: unknown) => err,
    );
    expect(e).toBeInstanceOf(ArgumentError);
    expect((e as Error).message).toBe("Rendering layouts from an absolute path is not supported.");
  });

  it("re-raises MissingTemplate when the layout does not exist in any format", async () => {
    const lc = new LookupContext();
    vi.spyOn(lc, "findTemplate").mockReturnValueOnce(fakeTemplate("content"));
    const renderer = new TemplateRenderer(lc);
    const e = await (async () =>
      renderer.render(ctx, { template: "posts/show", layout: "layouts/missing" }))().catch(
      (err: unknown) => err,
    );
    expect(e).toBeInstanceOf(MissingTemplate);
  });
});

describe("TemplateRenderer html:", () => {
  it("rendering HTML should escape the string if it is not HTML safe", async () => {
    const renderer = new TemplateRenderer(new LookupContext());
    const result = await renderer.render(ctx, { html: "<p>hello world</p>" });
    expect(String(result.body)).toBe("&lt;p&gt;hello world&lt;/p&gt;");
  });

  it("rendering HTML should not escape the string if it is HTML safe", async () => {
    const renderer = new TemplateRenderer(new LookupContext());
    const result = await renderer.render(ctx, { html: htmlSafe("<p>hello world</p>") });
    expect(String(result.body)).toBe("<p>hello world</p>");
  });
});

describe("TemplateRenderer _layout_for blocks", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the template and the layout with a view._layout_for block (template_renderer.rb:66,77)", async () => {
    const layoutFor = vi.fn((...name: unknown[]) => `<${name.join(",")}>`);
    const view = {
      viewRenderer: { cacheHits: {} },
      _layoutFor: layoutFor,
      viewFlow: { set: () => {} },
    } as unknown as ViewContext;
    const template: RenderableTemplate = {
      identifier: "t",
      format: ":html",
      render: vi.fn((_v, _l, _b, _o, block) => String(block!("sidebar"))),
    };
    const layout: RenderableTemplate = {
      identifier: "l",
      format: ":html",
      render: vi.fn((_v, _l, _b, _o, block) => `[${String(block!())}]`),
    };
    const lc = new LookupContext();
    vi.spyOn(lc, "findTemplate").mockReturnValue(template);
    const renderer = new TemplateRenderer(lc);
    vi.spyOn(renderer as unknown as Record<string, () => unknown>, "findLayout").mockReturnValue(
      layout,
    );

    const result = await renderer.render(view, { template: "t", layout: "l" });
    expect(result.body).toBe("[<>]");
    expect(layoutFor).toHaveBeenCalledWith("sidebar");
  });
});
