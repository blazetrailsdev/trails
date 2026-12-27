import { describe, it, expect } from "vitest";

import { Base } from "../../lib/base.js";
import { LookupContext } from "../../lib/lookup-context.js";
import "../../lib/template.js";
import { FixtureResolver } from "../../lib/testing/resolvers.js";
import { Handlers } from "../../lib/template/handlers.js";

describe("Template::Handlers.extended", () => {
  const buildView = (): Base => {
    const resolver = new FixtureResolver({
      "test/greeting.html": "<p>Hello</p>",
      "ruby_template.ruby":
        'let body = "";\nbody += ["Hello", "from", "Ruby", "code"].join(" ");\nreturn body;',
      "test/namespace.builder": 'xml.rdf(Symbol.for("RDF"), { about: Symbol.for("&rdf;") });',
      "test/comments.builder":
        'xml.commentBang(Symbol.for("a")); xml.commentBang(65); xml.commentBang(":a");',
    });
    const lookupContext = new LookupContext(null, {}, []);
    lookupContext.appendViewPaths([resolver]);
    return new (Base.withEmptyTemplateCache())(lookupContext, {}, null);
  };

  it("registers raw as the default and the tse, html and ruby handlers", () => {
    expect(Handlers.extensions()).toEqual([":raw", ":tse", ":html", ":builder", ":ruby"]);
  });

  it("renders a .html template through the Html handler", async () => {
    expect(String(await buildView().render({ template: "test/greeting" }))).toBe("<p>Hello</p>");
  });

  it("renders a .ruby template's source verbatim as code", async () => {
    expect(String(await buildView().render({ template: "ruby_template" }))).toBe(
      "Hello from Ruby code",
    );
  });

  it("a .builder template's comment takes to_s of its text", async () => {
    expect(String(await buildView().render({ template: "test/comments" }))).toBe(
      "<!-- a -->\n<!-- 65 -->\n<!-- :a -->\n",
    );
  });

  it("a .builder template writes a namespace and an unescaped attribute as Symbols", async () => {
    expect(String(await buildView().render({ template: "test/namespace" }))).toBe(
      '<rdf:RDF about="&rdf;"/>\n',
    );
  });
});
