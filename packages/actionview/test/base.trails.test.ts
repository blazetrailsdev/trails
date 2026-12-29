import { afterEach, describe, it, expect } from "vitest";
import { include, TopLevel as TopLevelConstants } from "@blazetrails/activesupport";

import { isModuleIncluded } from "@blazetrails/ruby-compat";

import { Base } from "../lib/base.js";
import { Context } from "../lib/context.js";
import { Helpers } from "../lib/helpers.js";
import { CaptureHelper } from "../lib/helpers/capture-helper.js";
import { ContentExfiltrationPreventionHelper } from "../lib/helpers/content-exfiltration-prevention-helper.js";
import { OutputSafetyHelper } from "../lib/helpers/output-safety-helper.js";
import { SanitizeHelper } from "../lib/helpers/sanitize-helper.js";
import { TagHelper } from "../lib/helpers/tag-helper.js";
import { TextHelper } from "../lib/helpers/text-helper.js";
import { UrlHelper } from "../lib/helpers/url-helper.js";
import { LookupContext } from "../lib/lookup-context.js";
import { Template } from "../lib/template.js";
import { TSE } from "../lib/template/handlers/tse.js";
import { FixtureResolver } from "../lib/testing/resolvers.js";

const TopLevel = TopLevelConstants as Record<string, unknown>;

describe("ActionView::Base include Helpers, Context (base.rb:158)", () => {
  it("includes the helper modules as live modules, with their own includes", () => {
    for (const mod of [Helpers, Context, UrlHelper, TextHelper, TagHelper, SanitizeHelper]) {
      expect(isModuleIncluded(Base, mod)).toBe(true);
    }
    expect(isModuleIncluded(Base, CaptureHelper)).toBe(true);
    expect(isModuleIncluded(Base, OutputSafetyHelper)).toBe(true);
    expect(isModuleIncluded(Base, ContentExfiltrationPreventionHelper)).toBe(true);
  });

  it("gives url_helper.rb:26-27 and text_helper.rb:39-41 their includes", () => {
    const Url = class {};
    include(Url, UrlHelper);
    expect(isModuleIncluded(Url, TagHelper)).toBe(true);
    expect(isModuleIncluded(Url, ContentExfiltrationPreventionHelper)).toBe(true);
    expect(isModuleIncluded(Url, CaptureHelper)).toBe(true);

    const Text = class {};
    include(Text, TextHelper);
    expect(isModuleIncluded(Text, SanitizeHelper)).toBe(true);
    expect(isModuleIncluded(Text, TagHelper)).toBe(true);
    expect(isModuleIncluded(Text, OutputSafetyHelper)).toBe(true);
    expect(isModuleIncluded(Text, UrlHelper)).toBe(false);
  });

  it("resolves _layout_for through RenderingHelper, whose super reaches Context", async () => {
    const view = new (Base.withEmptyTemplateCache())(null, {}, null);
    view.viewFlow.set("layout", "body");
    expect(String(view._layoutFor())).toBe("body");
    const layoutFor = view._layoutFor as (...args: unknown[]) => unknown;
    expect(String(await layoutFor.call(view, "x", () => "captured"))).toBe("captured");
  });
});

describe("ActionView::Base#in_rendering_context", () => {
  it("swaps view_renderer with lookup_context and restores both (base.rb:290-309)", () => {
    const lookupContext = new LookupContext([]);
    const view = new (Base.withEmptyTemplateCache())(lookupContext, {}, null);
    const oldViewRenderer = view.viewRenderer;

    view.inRenderingContext({ formats: [":json"] }, (renderer) => {
      expect(view.viewRenderer).toBe(renderer);
      expect(view.lookupContext).not.toBe(lookupContext);
      expect(view.viewRenderer).not.toBe(oldViewRenderer);
      expect(view.viewRenderer.lookupContext).toBe(view.lookupContext);
    });

    expect(view.lookupContext).toBe(lookupContext);
    expect(view.viewRenderer).toBe(oldViewRenderer);
  });
});

describe("ActionView::Base#render returns the renderer body unwrapped", () => {
  const renderTse = async (source: string): Promise<string> => {
    Template.registerTemplateHandler("tse", new TSE());
    const lookupContext = new LookupContext(null, {}, []);
    lookupContext.appendViewPaths([new FixtureResolver({ "test/_bold.html.tse": "<b>bold</b>" })]);
    const view = new (Base.withEmptyTemplateCache())(lookupContext, {}, null);
    return String(
      await new Template(source, "t", new TSE(), { locals: [], format: ":html" }).render(view, {}),
    );
  };

  it("escapes a render plain: body appended by <%= %> (template/text.rb:23-25)", async () => {
    expect(await renderTse('<%= render({ plain: "<b>" }) %>')).toBe("&lt;b&gt;");
  });

  it("does not escape a render partial: body, an OutputBuffer#to_s (template.rb:272)", async () => {
    expect(await renderTse('<%= render({ partial: "test/bold" }) %>')).toBe("<b>bold</b>");
  });
});

describe("ActionView::Base class-hosted accessors", () => {
  afterEach(() => {
    TSE.tseTrimMode = "-";
  });

  it("stores the field_error_proc default as the proc itself", () => {
    const view = new (Base.withEmptyTemplateCache())(null, {}, null);
    expect(typeof Base.fieldErrorProc).toBe("function");
    expect(String(Base.fieldErrorProc.call(view, "<input>", null))).toContain("field_with_errors");
    expect(view.fieldErrorProc).toBe(Base.fieldErrorProc);
  });

  it("delegates erb_trim_mode= to the handler", () => {
    Base.tseTrimMode = ">";
    expect(TSE.tseTrimMode).toBe(">");
  });
});

describe("ActionView::Base#initialize Routing::UrlFor segment", () => {
  it("a bare view sets no own _routes", () => {
    expect(Object.hasOwn(Base.empty(), "_routes")).toBe(false);
  });
});

describe("overlapping renders of one view", () => {
  const TEMPLATES = {
    "a/_one.html.tse":
      "<%= capture(async () => { %>1<% await tick() %><%= virtualPath %><% }) %><% await tick() %><%= currentTemplate.virtualPath %>",
    "a/_two.html.tse":
      "<%= capture(async () => { %>2<% await tick() %><%= virtualPath %><% }) %><%= currentTemplate.virtualPath %>",
  };

  it("render what sequential renders do and leave the view as it was", async () => {
    const view = new (Base.withEmptyTemplateCache())(
      new LookupContext([new FixtureResolver(TEMPLATES)]),
      {},
      null,
    );
    Object.assign(view, { tick: () => new Promise((resolve) => setTimeout(resolve, 1)) });
    const { outputBuffer, virtualPath, currentTemplate } = view;
    const partials = ["a/one", "a/two", "a/one"];
    const sequential: string[] = [];
    for (const partial of partials) sequential.push(String(await view.render({ partial })));
    const overlapping = await Promise.all(partials.map((partial) => view.render({ partial })));

    expect(sequential[1]).toContain("2");
    expect(overlapping.map(String)).toEqual(sequential);
    expect(view.outputBuffer).toBe(outputBuffer);
    expect(view.virtualPath).toBe(virtualPath);
    expect(view.currentTemplate).toBe(currentTemplate);
  });

  it("keep each render's own formats and leave the view's lookup context as it was", async () => {
    const formats = "<% await tick() %><%= String(lookupContext.formats[0]) %>";
    const view = new (Base.withEmptyTemplateCache())(
      new LookupContext([
        new FixtureResolver({ "a/_f.html.tse": formats, "a/_f.json.tse": formats }),
      ]),
      {},
      null,
    );
    Object.assign(view, { tick: () => new Promise((resolve) => setTimeout(resolve, 1)) });
    const { lookupContext, viewRenderer } = view;
    const options = [":json", ":html", ":json"].map((format) => ({
      partial: "a/f",
      formats: [format],
    }));
    const sequential: string[] = [];
    for (const each of options) sequential.push(String(await view.render(each)));
    const overlapping = await Promise.all(options.map((each) => view.render(each)));

    expect(sequential).toEqual([":json", ":html", ":json"]);
    expect(overlapping.map(String)).toEqual(sequential);
    expect(view.lookupContext).toBe(lookupContext);
    expect(view.viewRenderer).toBe(viewRenderer);
  });
});

describe("what a template's bare names resolve to", () => {
  const render = (source: string, helpers: object = {}) => {
    const view = new (Base.withEmptyTemplateCache())(
      new LookupContext([new FixtureResolver({ "a/_t.html.tse": source })]),
      {},
      null,
    );
    Object.assign(view, helpers);
    return Promise.resolve(view.render({ partial: "a/t" })).then(String);
  };

  it("reads Date as JavaScript's Date, and Ruby's through TopLevel", async () => {
    expect(await render('<%= new Date("2026-12-28").toISOString() %>')).toBe(
      "2026-12-28T00:00:00.000Z",
    );
    expect(await render('<%= TopLevel.Date.parse("2026-12-28").toString() %>')).toBe("2026-12-28");
    expect(await render("<%= Date %>", { Date: "mine" })).toBe("mine");
  });

  it("reaches isPresent, isBlank and presence, and an app's own helper wins", async () => {
    expect(await render('<%= isBlank(" ") %> <%= isPresent("a") %> <%= presence("b") %>')).toBe(
      "true true b",
    );
    expect(await render('<%= isPresent("a") %>', { isPresent: () => "mine" })).toBe("mine");
  });

  it("runs a block whatever the names Set and Promise mean to the template", async () => {
    const times = (n: number, block: () => unknown) => {
      for (let i = 0; i < n; i++) block();
    };
    const later = (value: string) => new Promise((done) => setTimeout(() => done(value), 5));
    expect(
      await render('<% times(1, () => { %><%= later("a") %>b<% }) %>c', {
        times,
        later,
        Set: "mine",
        Promise: "mine",
      }),
    ).toBe("abc");
  });

  it("reads a constant the app autoloads", async () => {
    TopLevel.CoverSheet = class CoverSheet {
      static title = "Sheet";
    };
    try {
      expect(await render("<%= CoverSheet.title %>")).toBe("Sheet");
    } finally {
      delete TopLevel.CoverSheet;
    }
  });
});
