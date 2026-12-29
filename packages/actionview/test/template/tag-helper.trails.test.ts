import { Parameters } from "@blazetrails/actionpack";
import { toFormParams } from "../../lib/helpers/url-helper.js";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from "vitest";
import { CodeGenerator } from "@blazetrails/activesupport";
import {
  contentTag,
  tag as _tag,
  tokenList,
  TagBuilder,
  tagBuilder as _tagBuilder,
} from "../../lib/helpers/tag-helper.js";
import { safeJoin, toSentence } from "../../lib/helpers/output-safety-helper.js";
import { Base } from "../../lib/base.js";
import { LookupContext } from "../../lib/lookup-context.js";
import {
  fieldId,
  fieldName,
  sanitizeToId,
  selectTag,
  submitTag as _submitTag,
} from "../../lib/helpers/form-tag-helper.js";
import { Hash, rbObjRespondTo } from "@blazetrails/ruby-compat";

const view = new (Base.withEmptyTemplateCache())(null, {}, null);
const tag = _tag.bind(view);
const tagBuilder = _tagBuilder.bind(view);
const submitTag = _submitTag.bind(view);

const hashOf = (entries: Record<string, unknown>): Hash<string, unknown> => {
  const hash = new Hash<string, unknown>();
  for (const [key, value] of Object.entries(entries)) hash.set(key, value);
  return hash;
};

describe("TagHelperTest", () => {
  describe("TagBuilder", () => {
    it("constructor stores view context", () => {
      const builder = new TagBuilder(view);
      expect(builder.viewContext).toBe(view);
    });

    it("emits a tag through the prototype chain on a real TagBuilder", () => {
      class Builder extends TagBuilder {
        #mark = "own";
        mark() {
          return this.#mark;
        }
      }
      const builder = new Builder(view) as Builder & Record<string, any>;
      expect(builder.mark()).toBe("own");
      expect(builder.svg().toString()).toBe("<svg></svg>");
      expect(builder).toBeInstanceOf(TagBuilder);
      expect(Object.getPrototypeOf(builder)).toBe(Builder.prototype);
      const memo = tagBuilder();
      expect(Object.getPrototypeOf(memo)).toBe(TagBuilder.prototype);
      expect(tagBuilder()).toBe(memo);
      expect(rbObjRespondTo(memo, "svg")).toBe(true);
    });

    it("tagString builds a content tag", async () => {
      const builder = new TagBuilder(view);
      expect((builder as any).tagString("p", "Hi").toString()).toBe("<p>Hi</p>");
      expect((builder as any).tagString("p", null, { class: "x" }).toString()).toBe(
        '<p class="x"></p>',
      );
      expect(
        (await (builder as any).tagString("p", null, undefined, { block: () => "Yo" })).toString(),
      ).toBe("<p>Yo</p>");
    });

    it("generates prototype methods for Rails' element list", () => {
      const t = tag() as any;
      for (const name of ["div", "br", "circle", "animateMotion"]) {
        expect(Object.getOwnPropertyDescriptor(TagBuilder.prototype, name)?.enumerable).toBe(false);
        expect(t[name]).toBe(TagBuilder.prototype[name]);
      }
      expect("svg" in TagBuilder.prototype).toBe(false);
      expect(t.svg().toString()).toBe("<svg></svg>");
    });

    it("names a multi-word element in kebab-case, and an SVG one as SVG does", async () => {
      const view = new (Base.withEmptyTemplateCache())(new LookupContext(null, {}, []), {}, null);
      const rendered = await view.render({
        inline:
          '<%= tag().turboFrame("a", { id: "b" }) %><%= tag().linearGradient("c") %><%= tag().h1("d") %>' +
          '<%= tag().myXButton("e") %>',
      });
      expect(String(rendered)).toBe(
        '<turbo-frame id="b">a</turbo-frame><linearGradient>c</linearGradient><h1>d</h1>' +
          "<my-x-button>e</my-x-button>",
      );
    });

    it("defineVoidElement registers a void element", () => {
      CodeGenerator.batch(TagBuilder, "", 0, (codeGenerator) =>
        TagBuilder.defineVoidElement("custom-void", { codeGenerator }),
      );
      const t = tag() as any;
      expect(t["custom-void"]().toString()).toBe("<custom-void>");
    });

    it("defineSelfClosingElement registers a self-closing element", () => {
      CodeGenerator.batch(TagBuilder, "", 0, (codeGenerator) =>
        TagBuilder.defineSelfClosingElement("custom-selfclose", { codeGenerator }),
      );
      const t = tag() as any;
      expect(t["custom-selfclose"]().toString()).toBe("<custom-selfclose />");
    });

    it("defineElement with methodName aliases", () => {
      CodeGenerator.batch(TagBuilder, "", 0, (codeGenerator) =>
        TagBuilder.defineElement("my-elem", { codeGenerator, methodName: "my_alias" }),
      );
      const t = tag() as any;
      expect(t.my_alias("x").toString()).toBe("<my-elem>x</my-elem>");
    });
  });

  describe("tagBuilder()", () => {
    it("returns the shared TagBuilder proxy", () => {
      const b = tagBuilder() as any;
      expect(b.span("hi").toString()).toBe("<span>hi</span>");
    });
  });

  describe("OutputSafetyHelper re-exports", () => {
    it("safeJoin", () => {
      expect(safeJoin(["a", "b"], "-").toString()).toBe("a-b");
    });
    it("toSentence", () => {
      expect(toSentence(["a", "b", "c"]).toString()).toBe("a, b, and c");
    });
  });

  describe("tag_options walks a ruby-compat Hash (tag_helper.rb:248-290)", () => {
    it("expands a Hash under data:", () => {
      expect(String(tag("div", { data: hashOf({ foo: "bar" }) }))).toBe('<div data-foo="bar" />');
    });

    it("expands a Hash under aria:", () => {
      expect(String(tag("div", { aria: hashOf({ label: "Search" }) }))).toBe(
        '<div aria-label="Search" />',
      );
    });

    it("renders a Hash passed as the whole options", () => {
      expect(String(tag("div", hashOf({ id: "x", data: hashOf({ foo: "bar" }) }) as any))).toBe(
        '<div id="x" data-foo="bar" />',
      );
    });

    it("submit_tag renders a data: Hash (form_tag_helper.rb:1060-1073)", () => {
      expect(String(submitTag("Save", hashOf({ data: hashOf({ disable_with: "x" }) })))).toBe(
        '<input type="submit" name="commit" value="Save" data-disable-with="x" />',
      );
    });
  });
});

describe("a Symbol in a tag attribute", () => {
  it("is written by its name, escaped or not", () => {
    const kind = Symbol.for("big");
    const options = { kind, aria: { live: kind }, data: new Hash().set(kind, 1) };
    const html = '<br kind="big" aria-live="big" data-big="1" />';
    expect(tag("br", options).toString()).toBe(html);
    expect(tag("br", options, false, false).toString()).toBe(html);
    expect(submitTag(kind).toString()).toContain('data-disable-with="big"');
  });

  it("is written by its name as a data value, a token and content", () => {
    const a = Symbol.for("a");
    const br = (options: unknown, escape = true) =>
      tag("br", options as never, false, escape).toString();
    expect(br({ data: { kind: a } })).toBe('<br data-kind="a" />');
    expect(br({ class: [a, "b"] })).toBe('<br class="a b" />');
    expect(br({ class: [a, "b"], rel: [a, "b"] }, false)).toBe('<br class="a b" rel="a b" />');
    expect(tokenList(a, "b").toString()).toBe("a b");
    for (const escape of [true, false]) {
      expect(contentTag.call(view, "p", a, null, escape).toString()).toBe("<p>a</p>");
    }
    expect(safeJoin([a, "b"], " ").toString()).toBe("a b");
  });

  it("is part of a field name and id by its name", () => {
    const [post, title, sub] = [Symbol.for("post"), Symbol.for("title"), Symbol.for("sub")];
    expect(fieldName.call(view as never, post, title, sub)).toBe("post[title][sub]");
    expect(fieldName.call(view as never, post, title, { index: sub })).toBe("post[sub][title]");
    expect(fieldName.call(view as never, null, title)).toBe("title");
    expect(fieldId.call(view as never, post, title, sub, { index: 1 })).toBe("post_1_title_sub");
    expect(selectTag.call(view as never, post as never, null, { multiple: true }).toString()).toBe(
      '<select name="post[]" id="post" multiple="multiple"></select>',
    );
  });

  it("names a boolean, data or aria attribute", () => {
    const options = new Hash()
      .set(Symbol.for("disabled"), true)
      .set(Symbol.for("data"), { a: 1 })
      .set(Symbol.for("aria"), { label: "x" });
    expect(tag("br", options).toString()).toBe(
      '<br disabled="disabled" data-a="1" aria-label="x" />',
    );
    expect(sanitizeToId(Symbol.for("x"))).toBe("x");
  });
});

describe("toFormParams", () => {
  it("names each field of a Hash and of permitted Parameters", () => {
    const fields = [
      { name: "a", value: "1" },
      { name: "b[c]", value: "2" },
    ];
    const [a, b, c] = [Symbol.for("a"), Symbol.for("b"), Symbol.for("c")];
    expect(toFormParams(new Hash().set(a, 1).set(b, new Hash().set(c, 2)))).toEqual(fields);
    expect(toFormParams(new Parameters({ a: 1, b: { c: 2 } }).permitBang())).toEqual(fields);
  });
});
