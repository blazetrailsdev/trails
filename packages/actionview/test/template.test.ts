import { htmlSafe } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat";
import { rbStrEnumerateLines } from "@blazetrails/ruby-compat/string/each";
import { describe, expect, it, vi } from "vitest";
import { Base } from "../lib/base.js";
import { OutputBuffer } from "../lib/buffers.js";
import { Template } from "../lib/template.js";
import { StrictLocalsError, SyntaxErrorInTemplate, TemplateError } from "../lib/template/error.js";
import { type TemplateHandler } from "../lib/template/handlers.js";
import { Raw } from "../lib/template/handlers/raw.js";
import { TSE } from "../lib/template/handlers/tse.js";

const echo: TemplateHandler = {
  call: (_template, source) =>
    `return ${JSON.stringify(`${source}::`)} + JSON.stringify(localAssigns);`,
};

const view = (): Base => new (Base.withEmptyTemplateCache())(null, {}, null);

describe("ActionView::Template (smoke)", () => {
  it("stores Rails-named attrs and derives variable from virtualPath", () => {
    const t = new Template("hi", "posts/_form", echo, {
      virtualPath: "posts/_form.html.tse",
      format: "html",
      variant: "phone",
      locals: ["a"],
    });
    expect(t.identifier).toBe("posts/_form");
    expect(t.format).toBe("html");
    expect(t.variant).toBe("phone");
    expect(t.variable).toBe("form");
    expect(t.locals).toEqual(["a"]);
  });

  it("strict_locals! strips the magic comment and memoizes the signature", () => {
    const t = new Template("<%# locals: (headline:, alerts: []) %>\nbody", "x", echo, {
      locals: [],
      format: ":html",
    });
    expect(t.strictLocalsBang()).toBe("headline:, alerts: []");
    expect(t.source).not.toMatch(/locals:/);
    expect(t.isStrictLocals()).toBe(true);
    expect(t.locals).toBeNull();

    const afterFirst = t.source;
    expect(t.strictLocalsBang()).toBe("headline:, alerts: []");
    expect(t.source).toBe(afterFirst);
  });

  it("render delegates to the handler and wraps non-TemplateError failures", async () => {
    const t = new Template("hi", "x", echo, { locals: [], format: ":html" });
    expect(await t.render(view(), { name: "ada" })).toBe(`hi::${JSON.stringify({ name: "ada" })}`);

    const boom = new Template(
      "hi",
      "y",
      {
        call: () => {
          throw new Error("boom");
        },
      },
      { locals: [], format: ":html" },
    );
    await expect(boom.render(view())).rejects.toThrow(TemplateError);
  });

  it("render returns nil when given a buffer and the _run result verbatim otherwise", async () => {
    const handler: TemplateHandler = { call: () => "return 42;" };
    const t = new Template("hi", "z", handler, { locals: [], format: ":html" });
    expect(await t.render(view(), {})).toBe(42);

    const raw = new Template("<b>", "r", new Raw(), { locals: [], format: ":html" });
    expect(String(await raw.render(view(), {}))).toBe("<b>");

    const tse = new Template("hi", "w", new TSE(), { locals: [], format: ":html" });
    const buffer = new OutputBuffer();
    expect(await tse.render(view(), {}, buffer)).toBeNull();
    expect(buffer.toStr()).toBe("hi");
  });

  it("compile raises SyntaxErrorInTemplate when the compiled source will not parse", async () => {
    const t = new Template(
      "x",
      "posts/show",
      { call: () => "((((" },
      { locals: [], format: ":html" },
    );
    let raised: unknown;
    try {
      await t.render(view());
    } catch (e) {
      raised = e;
    }
    expect(raised).toBeInstanceOf(SyntaxErrorInTemplate);
    expect((raised as Error).message).toBe(
      "Encountered a syntax error while rendering template: check x\n",
    );
  });

  it("annotated_source_code numbers the offending code string", async () => {
    const t = new Template(
      "one\ntwo",
      "posts/show",
      { call: () => "((((" },
      { locals: [], format: ":html" },
    );
    let raised: unknown;
    try {
      await t.render(view());
    } catch (e) {
      raised = e;
    }
    expect((raised as SyntaxErrorInTemplate).annotatedSourceCode()).toEqual([
      "1:    one",
      "2:    two",
    ]);
  });

  it("line_number and annotated_source_code report the template line", () => {
    const t = new Template("one\ntwo\nthree", "posts/show.html.tse", echo, {
      locals: [],
      format: ":html",
    });
    const original = new Error("boom");
    original.message = "posts/show.html.tse:2: boom";
    const error = new TemplateError(t, original);
    expect(error.lineNumber()).toBe("2");
    expect(error.annotatedSourceCode()).toEqual(["    1: one", "    2: two", "    3: three"]);
  });

  it("spot reports a location inside the compiled source", async () => {
    const t = new Template("<%= 1 %>", "posts/show", new TSE(), {
      locals: [],
      format: ":html",
    });
    await t.render(view());
    const spot = t.spot({ lineno: 1, column: 1 });
    expect(spot).not.toBeNull();
    expect(spot!.firstLineno).toBe(1);
    expect(spot!.scriptLines!.length).toBeGreaterThan(0);
  });

  it("spot of real compiled output translates back to the source column", async () => {
    for (const source of [
      "<%= this.boom() %>",
      "<p><%= user.name.foo %></p>",
      "<% this.boom(); %>",
    ]) {
      const name = source.includes("foo") ? "foo" : "boom";
      const t = new Template(source, "posts/show", new TSE(), { locals: [], format: ":html" });
      const compiled = rbStrEnumerateLines(
        (t as unknown as { compiledSource(): { source: string } }).compiledSource().source,
        [],
      );
      const index = compiled.findIndex((line) => line.includes(`.${name}`));
      const column = compiled[index].indexOf(`.${name}`) + 2;

      const spot = t.spot({ lineno: index + 1, column })!;
      const translated = new TSE().translateLocation(spot, null, source);

      expect(translated).not.toBeNull();
      expect(translated!.firstLineno).toBe(1);
      expect(source.slice(translated!.firstColumn, translated!.lastColumn)).toBe(name);
    }
  });

  it("exposes Template.Error for the Rails-spelled nesting", () => {
    expect(Template.Error).toBe(TemplateError);
  });

  describe("#translate_location", () => {
    const spot = () => ({
      snippet: "",
      firstLineno: 1,
      lastLineno: 1,
      firstColumn: 0,
      lastColumn: 0,
    });

    it("returns the spot unchanged when the handler has no translate_location", () => {
      const t = new Template("hi", "x", echo, { locals: [], format: ":html" });
      const s = spot();
      expect(t.translateLocation({ lineno: 1 }, s)).toBe(s);
    });

    it("falls back to the spot when the handler returns nil", () => {
      const handler: TemplateHandler = {
        ...echo,
        translateLocation: () => null,
      } as TemplateHandler;
      const t = new Template("hi", "x", handler, { locals: [], format: ":html" });
      const s = spot();
      expect(t.translateLocation({ lineno: 1 }, s)).toBe(s);
    });

    it("reaches the handler's translate_location", () => {
      const translated = spot();
      const handler: TemplateHandler = {
        ...echo,
        translateLocation: () => translated,
      } as TemplateHandler;
      const t = new Template("hi", "x", handler, { locals: [], format: ":html" });
      expect(t.translateLocation({ lineno: 1 }, spot())).toBe(translated);
    });

    it("reaches the Tse handler's translate_location", async () => {
      const source = "<%= 1 %>\n<%= boom %>\n";
      const handler = new TSE();
      const hook = vi.spyOn(handler, "translateLocation");
      const t = new Template(source, "t", handler, { locals: [], format: ":html" });
      const s = spot();

      expect(t.translateLocation({ lineno: 2 }, s)).toBeTruthy();
      expect(hook).toHaveBeenCalledWith(s, { lineno: 2 }, source);
    });
  });

  describe("#render", () => {
    const ctx = (extra: { view?: Base; yield?: string } = {}): { view?: Base; yield?: string } =>
      extra;

    const template = (source: string): Template =>
      new Template(source, "t", new TSE(), { locals: [], format: ":html" });

    const render = async (
      source: string,
      locals: Record<string, unknown> = {},
      extra: { view?: Base; yield?: string } = {},
    ): Promise<string> => {
      const view = extra.view ?? new (Base.withEmptyTemplateCache())(null, {}, null);
      if (extra.yield !== undefined) view.viewFlow.set("layout", extra.yield);
      return String(await template(source).render(view, locals));
    };

    it("executes the compiled template and returns its output", async () => {
      expect(await render("<h1>hi</h1>", {}, ctx())).toBe("<h1>hi</h1>");
    });

    it("resolves a local as a bare identifier", async () => {
      expect(await render("<%= name %>", { name: "Ada" }, ctx())).toBe("Ada");
    });

    it("escapes an unsafe local", async () => {
      expect(await render("<%= name %>", { name: "<b>" }, ctx())).toBe("&lt;b&gt;");
    });

    it("does not escape a raw() local", async () => {
      expect(await render("<%= raw(name) %>", { name: "<b>" }, ctx())).toBe("<b>");
    });

    it("runs code tags", async () => {
      const out = await render(
        "<% for (const n of names) { %><%= n %>,<% } %>",
        { names: ["a", "b"] },
        ctx(),
      );
      expect(out).toBe("a,b,");
    });

    it("lets a local shadow a same-named view helper", async () => {
      expect(await render("<%= raw %>", { raw: "local wins" }, ctx())).toBe("local wins");
    });

    it("emits the inner template's output for a bare yield in a layout", async () => {
      const out = await render("<main><%= yield %></main>", {}, ctx({ yield: "<p>body</p>" }));
      expect(out).toBe("<main><p>body</p></main>");
    });

    it("yields a section to the template's block, as trails-tsc's virtualizer binds it", async () => {
      const view = new (Base.withEmptyTemplateCache())(null, {}, null);
      view.viewFlow.set("layout", "body");
      view.viewFlow.set("sidebar", "side");
      view.viewFlow.set("footer", "foot");
      const out = await template(
        '<main><%= yield %></main><%= yield "sidebar" %><%= yield("footer") %><%== yield %>',
      ).render(view, {}, null, {}, (...name: unknown[]) => view._layoutFor(...(name as [string?])));
      expect(String(out)).toBe("<main>body</main>sidefootbody");
    });

    it("round-trips a named contentFor section", async () => {
      const out = await render(
        '<% contentFor("side", () => { %>aside<% }) %><%= _layoutFor("side") %>',
        {},
        ctx(),
      );
      expect(out).toBe("aside");
    });

    it("renders a nested partial through the view's render helper", async () => {
      const seen: Array<[string, Record<string, unknown>]> = [];
      const view = new (Base.withEmptyTemplateCache())(null, {}, null);
      view.render = (options) => {
        const hash = options as { partial: string; locals?: Record<string, unknown> };
        seen.push([hash.partial, hash.locals ?? {}]);
        return htmlSafe("<li>Ada</li>");
      };
      const out = await render(
        '<%= render({ partial: "users/user", locals: { user: user } }) %>',
        { user: "Ada" },
        ctx({ view }),
      );
      expect(out).toBe("<li>Ada</li>");
      expect(seen).toEqual([["users/user", { user: "Ada" }]]);
    });

    it("resolves an ActionView helper mixed onto the view as a bare identifier", async () => {
      expect(await render("<%= raw(value) %>", { value: "<b>" }, ctx())).toBe("<b>");
    });

    it("runs the compiled method with the view as `this`", async () => {
      const view = new (Base.withEmptyTemplateCache())(null, {}, null);
      const seen: unknown[] = [];
      (view as unknown as Record<string, unknown>).whoAmI = function (this: Base) {
        seen.push(this);
        return "ok";
      };
      expect(await render("<%= whoAmI() %>", {}, ctx({ view }))).toBe("ok");
      expect(seen).toHaveLength(1);
      expect(seen[0]).toBe(view);
    });

    it("memoizes the compiled method on the view's compiledMethodContainer", async () => {
      const view = new (Base.withEmptyTemplateCache())(null, {}, null);
      const container = view.compiledMethodContainer();
      const before = container._compiledMethods.size;
      const t = template("<%= n %>");
      await t.render(view, { n: 1 });
      const after = container._compiledMethods.size;
      await t.render(view, { n: 2 });
      expect(after).toBe(before + 1);
      expect(container._compiledMethods.size).toBe(after);
    });

    it("gives two withEmptyTemplateCache containers separate compiled methods", async () => {
      const a = new (Base.withEmptyTemplateCache())(null, {}, null);
      const b = new (Base.withEmptyTemplateCache())(null, {}, null);
      await template("<%= n %>").render(a, { n: 1 });
      expect(a.compiledMethodContainer()._compiledMethods.size).toBe(1);
      expect(b.compiledMethodContainer()._compiledMethods.size).toBe(0);
    });

    it("does not let the compiled function's own name shadow the render helper", async () => {
      await expect(render('<%= render({ partial: "p" }) %>', {}, ctx())).rejects.toThrow(
        /Cannot read properties of null/,
      );
    });

    it("enforces a strict-locals signature against the passed locals, not the helper scope", async () => {
      const source = "<%# locals: (name:) %>\n<%= name %>";
      expect(await render(source, { name: "Ada" }, ctx())).toContain("Ada");
      let raised: unknown;
      try {
        await render(source, { name: "Ada", extra: 1 }, ctx());
      } catch (e) {
        raised = e;
      }
      expect((raised as TemplateError).cause).toBeInstanceOf(StrictLocalsError);
      expect((raised as TemplateError).message).toBe("unknown local: :extra for t");
    });

    it("leaves an ArgumentError raised inside a strict-locals template body untranslated", async () => {
      const view = new (Base.withEmptyTemplateCache())(null, {}, null);
      (view as unknown as Record<string, unknown>).boom = () => {
        throw new ArgumentError("missing keyword: :other");
      };
      let raised: unknown;
      try {
        await template("<%# locals: (name:) %>\n<%= boom() %>").render(view, { name: "Ada" });
      } catch (e) {
        raised = e;
      }
      expect((raised as TemplateError).cause).toBeInstanceOf(ArgumentError);
      expect((raised as TemplateError).cause).not.toBeInstanceOf(StrictLocalsError);
    });

    it("memoizes the compile, so a second render of the same source reuses it", async () => {
      const view = new (Base.withEmptyTemplateCache())(null, {}, null);
      const t = template("<%= n %>");
      expect(String(await t.render(view, { n: 1 }))).toBe("1");
      expect(String(await t.render(view, { n: 2 }))).toBe("2");
      expect(view.compiledMethodContainer()._compiledMethods.size).toBe(1);
    });
  });
});
