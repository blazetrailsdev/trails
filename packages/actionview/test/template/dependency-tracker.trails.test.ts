import { describe, expect, it } from "vitest";

import { Base } from "../../lib/base.js";
import { PrismRenderParser } from "../../lib/render-parser/prism-render-parser.js";
import { RubyTracker } from "../../lib/dependency-tracker/ruby-tracker.js";
import { TSETracker } from "../../lib/dependency-tracker/tse-tracker.js";
import { PathSet } from "../../lib/path-set.js";
import { Template } from "../../lib/template.js";
import { TSE } from "../../lib/template/handlers/tse.js";
import { FixtureResolver } from "../../lib/testing/resolvers.js";

describe("TSETracker reads Template#source", () => {
  it("returns the same dependencies after the template has been compiled", async () => {
    Template.registerTemplateHandler("tse", new TSE());

    const template = new Template(
      `<%= render("comments/comment") %>`,
      "messages/_message",
      new TSE(),
      {
        locals: [],
        format: ":html",
        virtualPath: "messages/_message.html.tse",
      },
    );

    const before = new TSETracker("messages/_message", template, null).dependencies();
    expect(before).toEqual(["comments/comment"]);

    const view = new (Base.withEmptyTemplateCache())(null, {}, null);
    await template.render(view, { render: () => "" });

    expect(new TSETracker("messages/_message", template, null).dependencies()).toEqual(before);
  });
});

describe("TSETracker explicit dependencies", () => {
  it("de-duplicates a repeated Template Dependency comment", () => {
    const template = {
      source: `
      <%# Template Dependency: foo/bar %>
      <%# Template Dependency: foo/bar %>
    `,
      handler: null,
    } as unknown as Template;

    expect(new TSETracker("explicit/_dependencies", template, null).dependencies()).toEqual([
      "foo/bar",
    ]);
  });
});

describe("TSETracker interpolation holding an expression", () => {
  it("resolves an interpolation containing a quoted string to a wildcard", () => {
    const template = {
      source: '<%= render `orders/${variable || "default"}` %>',
      handler: null,
    } as unknown as Template;

    const viewPaths = new PathSet([
      new FixtureResolver({
        "orders/_line_item.html.tse": "",
        "orders/index.html.tse": "",
        "invoices/index.html.tse": "",
      }),
    ]);

    expect(new TSETracker("interpolation/_string", template, viewPaths).dependencies()).toEqual([
      "orders/_line_item",
      "orders/index",
    ]);
  });

  it("drops the wildcard when no view paths are given", () => {
    const template = {
      source: '<%= render `orders/${variable || "default"}` %>',
      handler: null,
    } as unknown as Template;

    expect(new TSETracker("interpolation/_string", template, null).dependencies()).toEqual([]);
  });
});

describe("RubyTracker render call parsing", () => {
  it("skips a render call whose template is not a string or a variable/call read", () => {
    const template = {
      source: "<%= render (opts) + more %>",
      handler: new TSE(),
      encodeBang(this: { source: string }) {
        return this.source;
      },
    } as unknown as Template;

    expect(new RubyTracker("messages/show", template).dependencies()).toEqual([]);
  });

  it("does not scan a render inside a string literal", () => {
    const template = {
      source: '<%= t("please render later") %>',
      handler: new TSE(),
      encodeBang(this: { source: string }) {
        return this.source;
      },
    } as unknown as Template;

    expect(new RubyTracker("messages/show", template).dependencies()).toEqual([]);
  });

  it("scans a render inside a backtick interpolation", () => {
    const template = {
      source: '<%= `${render("messages/message")}` %>',
      handler: new TSE(),
      encodeBang(this: { source: string }) {
        return this.source;
      },
    } as unknown as Template;

    expect(new RubyTracker("messages/show", template).dependencies()).toEqual(["messages/message"]);
  });

  it.each([
    `<%= render({ layout: "messages/layout" }, () => { %>body<% }) %>`,
    `<%= render("messages/layout", () => { %>body<% }) %>`,
  ])("does not count the block as an argument: %s", (source) => {
    const template = {
      source,
      handler: new TSE(),
      encodeBang: () => source,
    } as unknown as Template;
    expect(new RubyTracker("messages/show", template).dependencies()).toEqual(["messages/layout"]);
  });
});

describe("PrismRenderParser comments and regexps", () => {
  it.each([
    `// don't cache\nrender("a/b")`,
    `/* don't */ render("a/b")`,
    `const r = /'/; render("a/b")`,
    `const r = /[/']/g; render("a/b")`,
    `const half = total / 2; render("a/b"); const x = "/"`,
    `render(/* it's */ "a/b")`,
    `// render("x/y")\nrender("a/b")`,
  ])("finds only the live render in %s", (code) => {
    expect(new PrismRenderParser("test/show", code).renderCalls()).toEqual(["a/_b"]);
  });
});

describe("PrismRenderParser partial directories", () => {
  it("keeps a directory's leading underscore and dasherizes the rest", () => {
    const parser = new PrismRenderParser(
      "test/show",
      `render({ partial: "admin_posts/_shared_files/partial" })`,
    );
    expect(parser.renderCalls()).toEqual(["admin-posts/_shared-files/_partial"]);
  });
});

describe("TSETracker static dependencies", () => {
  it("names a view directory as the partial lookup does", () => {
    const template = {
      source:
        '<%= render "my_things/thing" %><%= render "_shared/two_words/my_thing" %><%= render "my_thing" %>',
      handler: null,
    } as unknown as Template;

    expect(new TSETracker("a/show", template, null).dependencies()).toEqual([
      "my-things/thing",
      "_shared/two-words/my_thing",
      "a/my_thing",
    ]);
  });
});
