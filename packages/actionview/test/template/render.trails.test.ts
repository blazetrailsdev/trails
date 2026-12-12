import { beforeEach, describe, expect, it } from "vitest";

import { Base } from "../../lib/base.js";
import { LookupContext } from "../../lib/lookup-context.js";
import { Template } from "../../lib/template.js";
import { TSE } from "../../lib/template/handlers/tse.js";
import { FixtureResolver } from "../../lib/testing/resolvers.js";

class Customer {
  constructor(readonly name: string) {}
}

describe("Base#render collection: inside a template", () => {
  let view: Base;

  beforeEach(() => {
    Template.registerTemplateHandler("tse", new TSE());
    const resolver = new FixtureResolver({
      "test/_customer.html.tse": "Hello: <%= customer.name %>",
      "test/_list.html.tse": '<%= render({ partial: "test/customer", collection: customers }) %>',
      "test/_customer_with_var.html.tse": "<%= customer_with_var.name %>",
      "test/_prompt_item.html.tse": "<%= locals.groupName %>",
      "test/_strict_prompt_item.html.tse": "<%# locals: (locals:) -%><%= locals.groupName %>",
    });
    const lookupContext = new LookupContext(null, {}, []);
    lookupContext.appendViewPaths([resolver]);
    view = new (Base.withEmptyTemplateCache())(lookupContext, {}, null);
  });

  it("renders a partial collection from inside a compiled template", async () => {
    expect(
      String(
        await view.render({
          partial: "test/list",
          locals: { customers: [new Customer("david"), new Customer("mary")] },
        }),
      ),
    ).toBe("Hello: davidHello: mary");
  });

  it("treats as: false like an absent as:, deriving the local from the partial name", async () => {
    expect(
      String(
        await view.render({
          partial: "test/customer_with_var",
          collection: [new Customer("david"), new Customer("mary")],
          as: false,
        }),
      ),
    ).toBe("davidmary");
  });

  it("reads a local named locals through the bare identifier", async () => {
    const locals = { locals: { groupName: "Group 0" } };
    expect(String(await view.render("test/prompt_item", locals))).toBe("Group 0");
    expect(String(await view.render("test/strict_prompt_item", locals))).toBe("Group 0");
  });

  it("names an invalid Symbol as: without its colon", () => {
    expect(() =>
      view.render({
        partial: "test/customer",
        collection: [new Customer("david")],
        as: ":Foo",
      }),
    ).toThrow("The value (Foo) of the option `as` is not a valid Ruby identifier");
  });
});

describe("Base#render: a block body inside a template", () => {
  let view: Base;

  beforeEach(() => {
    Template.registerTemplateHandler("tse", new TSE());
    const resolver = new FixtureResolver({
      "test/_p.html.tse": "<b>p</b>",
      "test/_capture.html.tse":
        '[<%= capture(() => { %><%= render({ partial: "test/p" }) %><% }) %>]',
      "test/_content_tag.html.tse":
        '<%= contentTag("div", null, null, true, () => { %><%= render({ partial: "test/p" }) %><% }) %>',
      "test/_tag_builder.html.tse":
        '<%= tag().div(() => { %><%= render({ partial: "test/p" }) %><% }) %>',
      "test/_content_for.html.tse":
        '<%= contentFor("x", () => { %><%= render({ partial: "test/p" }) %><% }) %><%= contentFor("x") %>',
      "test/_form_with.html.tse":
        '<%= formWith({ url: "/x" }, (f) => { %><%= render({ partial: "test/p" }) %><% }) %>',
      "test/_for_each_code.html.tse":
        '<% [1, 2].forEach((i) => { %><%= render({ partial: "test/p" }) %><%= i %><% }) %>',
      "test/_for_each_promise.html.tse":
        "<% const rel = { forEach(f) { return Promise.resolve().then(() => [1, 2].forEach(f)); } } %>" +
        '<% rel.forEach((i) => { %><%= render({ partial: "test/p" }) %><%= i %><% }) %>after',
      "test/_call_then_for_each.html.tse":
        "<% const a = () => null %><% a(); [1, 2].forEach((p) => { %><%= p %><% }) %>END",
      "test/_content_for_code.html.tse":
        '<% contentFor("x", () => { %><%= render({ partial: "test/p" }) %><% }) %><%= contentFor("x") %>',
    });
    const lookupContext = new LookupContext(null, {}, []);
    lookupContext.appendViewPaths([resolver]);
    view = new (Base.withEmptyTemplateCache())(lookupContext, {}, null);
  });

  it("awaits a render nested inside a capture block", async () => {
    expect(String(await view.render({ partial: "test/capture" }))).toBe("[<b>p</b>]");
  });

  it("awaits a render nested inside a contentTag block", async () => {
    expect(String(await view.render({ partial: "test/content_tag" }))).toBe("<div><b>p</b></div>");
  });

  it("awaits a render nested inside a tag builder block", async () => {
    expect(String(await view.render({ partial: "test/tag_builder" }))).toBe("<div><b>p</b></div>");
  });

  it("awaits a render nested inside a contentFor block", async () => {
    expect(String(await view.render({ partial: "test/content_for" }))).toBe("<b>p</b>");
  });

  it("awaits a render nested inside a formWith block", async () => {
    expect(String(await view.render({ partial: "test/form_with" }))).toContain("<b>p</b></form>");
  });

  it("awaits a render nested inside a code-tag forEach block, in order", async () => {
    expect(String(await view.render({ partial: "test/for_each_code" }))).toBe("<b>p</b>1<b>p</b>2");
  });

  it("awaits a forEach that returns a promise, as a relation's does", async () => {
    expect(String(await view.render({ partial: "test/for_each_promise" }))).toBe(
      "<b>p</b>1<b>p</b>2after",
    );
  });

  it("keeps a forEach after another statement in render order", async () => {
    expect(String(await view.render({ partial: "test/call_then_for_each" }))).toBe("12END");
  });

  it("awaits a render nested inside a code-tag contentFor block", async () => {
    expect(String(await view.render({ partial: "test/content_for_code" }))).toBe("<b>p</b>");
  });
});
