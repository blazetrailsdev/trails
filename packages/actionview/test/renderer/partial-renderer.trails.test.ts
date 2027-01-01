import { beforeEach, describe, expect, it } from "vitest";
import { isHtmlSafe } from "@blazetrails/activesupport";
import { Base } from "../../lib/base.js";
import { LookupContext } from "../../lib/lookup-context.js";
import { Template } from "../../lib/template.js";
import { TSE } from "../../lib/template/handlers/tse.js";
import { FixtureResolver } from "../../lib/testing/resolvers.js";
import type { ViewContext } from "../../lib/renderer/abstract-renderer.js";
import type { Renderer } from "../../lib/renderer/renderer.js";

describe("PartialRenderer render blocks", () => {
  let lookupContext: LookupContext;
  let view: ViewContext;
  let renderer: Renderer;

  beforeEach(() => {
    Template.registerTemplateHandler("tse", new TSE());
    const resolver = new FixtureResolver({
      "layouts/_yield_only.html.tse": "<%= yield %>\n",
      "test/_partial.html.tse": "partial html",
      "admin/line-items/_line_item.html.tse": "item <%= line_item.name %>;",
      "test/_line-item.html.tse": "item <%= line_item %>;",
      "test/_layout_for_partial.html.tse": "Before (<%= name %>)\n<%= yield %>\nAfter",
    });
    lookupContext = new LookupContext(null, {}, ["test"]);
    lookupContext.appendViewPaths([resolver]);
    const base = new (Base.withEmptyTemplateCache())(lookupContext, {}, null);
    renderer = base.viewRenderer;
    view = base;
  });

  it("yields a partial to the caller's block through _layoutFor", async () => {
    const body = await renderer.renderPartial(
      view,
      { partial: "layouts/yield_only" },
      () => "Content from block!",
    );
    expect(String(body)).toBe("Content from block!\n");
  });

  it("yields a partial's layout to the rendered partial", async () => {
    const body = await renderer.renderPartial(view, {
      partial: "test/partial",
      layout: "test/layout_for_partial",
      locals: { name: "Foo!" },
    });
    expect(String(body)).toBe("Before (Foo!)\npartial html\nAfter");
  });

  it("yields a collection's layout to each rendered partial", async () => {
    const body = await renderer.renderPartial(view, {
      partial: "test/partial",
      collection: [1, 2],
      layout: "test/layout_for_partial",
      locals: { name: "Foo!" },
    });
    expect(String(body)).toBe(
      "Before (Foo!)\npartial html\nAfterBefore (Foo!)\npartial html\nAfter",
    );
  });

  it("names the local of a kebab-case partial in snake_case", async () => {
    const partial = "test/line-item";
    const collection = await renderer.renderPartial(view, { partial, collection: [1, 2] });
    expect(String(collection)).toBe("item 1;item 2;");
    const object = await renderer.renderPartial(view, { partial, object: 3 });
    expect(String(object)).toBe("item 3;");
  });

  it("marks a collection's joined body html_safe", async () => {
    const body = await renderer.renderPartial(view, {
      partial: "test/partial",
      collection: [1, 2],
      spacerTemplate: "test/partial",
    });
    expect(isHtmlSafe(body)).toBe(true);
    expect(String(body)).toBe("partial htmlpartial htmlpartial html");
  });

  it("finds a record's partial in the kebab-case directory of its partial path", async () => {
    const item = (name: string) => ({ name, toPartialPath: () => "admin/line_items/line_item" });
    expect(String(await renderer.renderPartial(view, { partial: item("one") }))).toBe("item one;");
    const items = [item("one"), item("two")];
    const body = await renderer.renderPartial(view, { partial: items });
    expect(String(body)).toBe("item one;item two;");
  });

  it("renders a plain array of records as a collection", async () => {
    const item = (name: string) => ({ name, toPartialPath: () => "admin/line_items/line_item" });
    const body = await renderer.renderPartial(view, { partial: [item("one"), item("two")] });
    expect(String(body)).toBe("item one;item two;");
    expect(await renderer.renderPartial(view, { partial: [] })).toBeNull();
    expect(String(body)).toBe("item one;item two;");
  });
});
