import ts from "typescript-5";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import {
  TseLocalsSignatureError,
  transpileTse,
  virtualizeTse,
  virtualizeTseWithDeltas,
} from "../../lib/plugins/tse.js";
import { compileJs } from "@blazetrails/tse-compiler";
import { tseLines, tsePosition } from "@blazetrails/tsc-core";
import * as RubyCompat from "@blazetrails/ruby-compat";
import { diagnose } from "../../lib/plugins/tse-diagnose.js";

describe("virtualizeTse", () => {
  it("awaits a flow read after a divided object in a template literal", () => {
    const out = virtualizeTse(
      '<% const h = `${times(1, () => { %>x<% })}b${{ k: 1 } / contentFor("s")}` %>',
    );
    expect(out).toContain('(await contentFor("s"))');
  });

  it("defaults to Record<string, unknown> when no locals declared", () => {
    const ts = virtualizeTse("<p>hi</p>");
    expect(ts).toContain("localAssigns: Record<string, unknown>");
    expect(ts).not.toContain("const {");
  });

  it("types empty `<%# locals: () %>` as Record<string, never> (Rails **nil parity)", () => {
    const out = virtualizeTse("<%# locals: () %><p>hi</p>");
    expect(out).toContain("localAssigns: Record<string, never>");
    const probe = out + "\nrender({} as RenderContext, { extra: 1 });";
    expect(diagnose(probe).join("\n")).toMatch(/not assignable|extra/i);
  });

  it("destructures locals and types them as unknown when no types block", () => {
    const ts = virtualizeTse("<%# locals: (user:, count: 0) %><%= user %>");
    expect(ts).toContain("localAssigns: { user: unknown; count?: unknown }");
    expect(ts).toContain("const { user, count = 0 } = localAssigns;");
  });

  it("lifts the types annotation verbatim (no unknown fields when types block present)", () => {
    const ts = virtualizeTse(
      "<%# locals: (user:) %><%! types: { user: { name: string } } !%><%= user.name %>",
    );
    expect(ts).toContain("localAssigns: { user: { name: string } }");
    expect(ts).toContain("const { user } = localAssigns;");
  });

  it("splits locals on top-level commas only", () => {
    const ts = virtualizeTse("<%# locals: (a: f(1, 2), b: [1, 2]) %>");
    expect(ts).toContain("const { a = f(1, 2), b = [1, 2] } = localAssigns;");
  });

  it("does not split commas inside string or template literals", () => {
    const ts = virtualizeTse("<%# locals: (a: \"x, y\", b: 'p, q', c: `t, ${x}, u`) %>");
    expect(ts).toContain("const { a = \"x, y\", b = 'p, q', c = `t, ${x}, u` } = localAssigns;");
  });

  it("shields unused destructured locals with `void name;`", () => {
    const out = virtualizeTse("<%# locals: (user:, count: 0) %><p>hi</p>");
    expect(out).toContain("const { user, count = 0 } = localAssigns;");
    expect(out).toContain("void user; void count;");
  });

  it("reports LineDeltas covering header and footer so diagnostics remap back to .tse", () => {
    const { ts, deltas } = virtualizeTseWithDeltas("<h1><%= 1 %></h1>");
    expect(deltas).toHaveLength(2);
    const [head, foot] = deltas;
    expect(head?.insertedAtLine).toBe(-1);
    const lines = ts.split("\n");
    expect(lines[head.lineCount - 1]).toContain("const _ob");
    expect(lines[foot.insertedAtLine + 1]).toContain("return _ob");
  });

  it("counts multi-line `<% %>` chunks as multiple virtual lines for the footer offset", () => {
    const { ts, deltas } = virtualizeTseWithDeltas("<% const x = 1;\nconst y = 2; %>hi");
    const [, foot] = deltas;
    const lines = ts.split("\n");
    expect(lines[foot.insertedAtLine + 1]).toContain("return _ob");
  });

  it("throws on unbalanced brackets in the locals signature", () => {
    expect(() => virtualizeTse("<%# locals: (a: (1, 2) %>")).toThrow(TseLocalsSignatureError);
  });

  it("throws on an unterminated string in the locals signature", () => {
    expect(() => virtualizeTse('<%# locals: (a: "oops) %>')).toThrow(TseLocalsSignatureError);
  });

  it("throws on mismatched bracket types", () => {
    expect(() => virtualizeTse("<%# locals: (a: {1, 2]) %>")).toThrow(/mismatched/);
  });

  it("accepts mixed named kwargs + `**nil` sentinel (Rails parity)", () => {
    const out = virtualizeTse("<%# locals: (user:, **nil) %><%= user %>");
    expect(out).toContain("const { user } = localAssigns;");
    expect(out).toContain("localAssigns: { user: unknown }");
  });

  it("throws on an empty / invalid local name", () => {
    expect(() => virtualizeTse("<%# locals: (: 1) %>")).toThrow(/invalid local name/);
    expect(() => virtualizeTse("<%# locals: (1bad: 1) %>")).toThrow(/invalid local name/);
  });

  it("throws on duplicate local names", () => {
    expect(() => virtualizeTse("<%# locals: (count:, count: 0) %>")).toThrow(
      /duplicate local name/,
    );
  });

  it("leaves positional and block parameters to Template#compile's non-keyword check", () => {
    const out = virtualizeTse("<%# locals: (user, count = {a: 1}, *rest, &block) %>");
    expect(out).not.toContain("} = localAssigns;");
  });

  it("still rejects a locals entry compile would not read as a parameter", () => {
    expect(() => virtualizeTse("<%# locals: (foo bar) %>")).toThrow(TseLocalsSignatureError);
    expect(() => virtualizeTse("<%# locals: (user user:) %>")).toThrow(/invalid local name/);
  });

  it("types a reserved-word keyword local without binding it", () => {
    const out = virtualizeTse("<%# locals: (class:, context:) %>");
    expect(out).toContain("localAssigns: { class: unknown; context: unknown }");
    expect(out).not.toContain("} = localAssigns;");
  });

  it("collects a named keyrest local with an object rest", () => {
    const out = virtualizeTse("<%# locals: (message: 'Hi', **kwargs) %>");
    expect(out).toContain("const { message = 'Hi', ...kwargs } = localAssigns;");
    expect(out).toContain("localAssigns: { message?: unknown; [key: string]: unknown }");
  });

  it("dispatches expression sites and preserves code chunks raw", () => {
    const out = virtualizeTse("<% if (n > 0) { %><%= n %><%== raw %><% } %>");
    expect(out).toContain("if (n > 0) {");
    expect(out).toContain("_ob.append(await (n));");
    expect(out).toContain("_ob.safeExprAppend(await (raw));");
    expect(out).toContain("}");
  });

  it("virtualizes a blockExpr with deferred append close", () => {
    const out = virtualizeTse("<%= forEach(items, (item) => { %><li><%= item %></li><% }) %>");
    const lines = out.split("\n");
    expect(out).toContain("_tseR = forEach(items, _tseBlock((item) => { const _tseP");
    expect(lines).toContain('  context.outputBuffer.safeAppend("<li>");');
    expect(out).toContain("  context.outputBuffer.append((_tseV = (item), ");
    expect(lines).toContain('  context.outputBuffer.safeAppend("</li>");');
    expect(out).toMatch(/return _tseP; \}\)\); if .* _ob\.append\(_tseR\); \}$/m);
  });

  it("virtualizes nested blockExprs and closes each in order", () => {
    const out = virtualizeTse("<%= outer((x) => { %><%= inner((y) => { %><% }) %><% }) %>");
    expect(out).toContain("_tseR = outer(_tseBlock((x) => { const _tseP");
    expect(out).toContain("_tseR = inner(_tseBlock((y) => { const _tseP");
    expect(out.match(/\.append\(_tseR\); \}$/gm)).toEqual([
      ".append(_tseR); }",
      ".append(_tseR); }",
    ]);
    expect(out).toContain(" context.outputBuffer.append(_tseR); }");
  });

  it("does not consume a blockExpr closer on inner code braces including } else {", () => {
    const out = virtualizeTse(
      "<%= forEach(items, (item) => { %><% if (x) { %><%= item %><% } else { %><%= other %><% } %><% }) %>",
    );
    expect(out).toContain("_tseR = forEach(items, _tseBlock((item) => { const _tseP");
    expect(out.match(/_ob\.append\(_tseR\); \}$/gm)).toHaveLength(1);
  });

  it("ignores braces inside strings when tracking block and function depth", () => {
    const inBlock = virtualizeTse('<%= f((x) => { %><% const s = "{"; %><%= x %><% }) %>');
    expect(inBlock).toMatch(/return _tseP; \}\)\); if /);
    const inFn = virtualizeTse('<% const each = (i) => { %><% const s = "}"; %><%= i %><% } %>');
    expect(inFn).toContain("  _ob.append(i);");
  });

  it("closes a blockExpr on a })) closer as compileJs does", () => {
    const out = virtualizeTse("<%= f(g((x) => { %>y<% })) %>");
    expect(out).toMatch(
      /_tseU\(\)\.o > 0 && _tseC\); \}\)\), w: .* _ob\.append\(_tseU\(\)\.r\); \}$/m,
    );
  });

  it.each([
    "<% const o = { k: 1 } %><%= o.k %>",
    "<%= f({ a: () => { %>x<% } }) %>",
    "<%= f({ a: () => { %>x<% }, b: () => { %>y<% } }) %>",
    "<%= two(() => { %>x<% }, () => { %>y<% }).length %>",
    "<%= `a${f(() => { %>x<% })} b` %>",
  ])("closes an output tag where its brackets close: %s", (src) => {
    const { diagnostics } = ts.transpileModule(virtualizeTse(src), { reportDiagnostics: true });
    expect(diagnostics).toEqual([]);
  });

  it("appends a raw or escape-ignored blockExpr unescaped as compileJs does", () => {
    const scope = { view: "object" };
    const src = "= li(() => { %>q<% }) %>";
    expect(virtualizeTse(`<%=${src}`)).toContain("_ob.safeExprAppend(_tseR); }");
    expect(virtualizeTse(`<%${src}`, { ...scope, escapeIgnore: true })).toContain(
      "_ob.safeExprAppend(_tseR); }",
    );
    expect(virtualizeTse(`<%${src}`)).toContain("_ob.append(_tseR); }");
  });

  it("rejects a function-form blockExpr as compileJs does", () => {
    expect(() => virtualizeTse("<%= each(items, function (item) { %>x<% }) %>")).toThrow(
      /must use arrow syntax/,
    );
  });

  it("throws a clear error when a blockExpr is never closed in virtualization", () => {
    expect(() => virtualizeTse("<%= forEach(items, (item) => { %>no closer")).toThrow(
      /block-expr.*never closed/,
    );
  });

  it("types named locals so a literal with an excess key is rejected and the declared keys pass", () => {
    const out = virtualizeTse("<%# locals: (count:) %><%= count %>");
    expect(out).toContain("localAssigns: { count: unknown }");
    const probe =
      out +
      "\nrender({} as RenderContext, { count: 1 });" +
      "\nrender({} as RenderContext, { count: 1, extra: 'x' });";
    expect(diagnose(probe)).toEqual([expect.stringMatching(/'extra' does not exist/)]);
  });

  it("emits TS that type-checks against the declared locals", () => {
    const source =
      "<%# locals: (user:) %><%! types: { user: { name: string } } !%>" +
      "<h1>Hello <%= user.name %></h1>";
    const out = virtualizeTse(source);
    expect(diagnose(out)).toEqual([]);
  });

  it("reports a tsc error when an expression mismatches the locals type", () => {
    const source =
      "<%# locals: (user:) %><%! types: { user: { name: string } } !%>" + "<%= user.missingProp %>";
    const out = virtualizeTse(source);
    const diags = diagnose(out);
    expect(diags.length).toBeGreaterThan(0);
    expect(diags.join("\n")).toMatch(/missingProp/);
  });

  describe("render() conditional locals generic", () => {
    const registryStub = [
      "export interface TemplateRegistry {",
      '  "users/user": { name: string };',
      '  "shared/empty": {};',
      "}",
      "export type TemplateLocals<T> = T;",
      "type SafeBuffer = string;",
      "type OutputBuffer = unknown;",
      fs
        .readFileSync(path.join(__dirname, "../../../actionview/lib/render-context.ts"), "utf8")
        .replace(/^import .*$/gmu, ""),
    ].join("\n");

    it("requires locals for a known partial with required properties", () => {
      const out = virtualizeTse("<%= context.render({ partial: 'users/user' }) %>");
      const diags = diagnose(out, { customStub: registryStub });
      expect(diags.length).toBeGreaterThan(0);
      expect(diags.join("\n")).toMatch(/locals|name/i);
    });

    it("accepts omitted locals when all properties are optional", () => {
      const out = virtualizeTse("<%= context.render({ partial: 'shared/empty' }) %>");
      expect(diagnose(out, { customStub: registryStub })).toEqual([]);
    });

    it("falls back to optional Record<string, unknown> for unknown partials", () => {
      const out = virtualizeTse("<%= context.render({ partial: 'unknown/thing' }) %>");
      expect(diagnose(out, { customStub: registryStub })).toEqual([]);
    });

    it("rejects wrong-shape locals for a known partial", () => {
      const out = virtualizeTse(
        "<%= context.render({ partial: 'users/user', locals: { wrong: 1 } }) %>",
      );
      const diags = diagnose(out, { customStub: registryStub });
      expect(diags.length).toBeGreaterThan(0);
      expect(diags.join("\n")).toMatch(/not assignable|wrong/i);
    });
  });

  describe("RenderContext ↔ TseRenderContext sync", () => {
    it("virtualizer RenderContext has every TseRenderContext member", () => {
      const ts = virtualizeTse("<h1>hi</h1>");
      const ifaceMatch = ts.match(/interface RenderContext \{([\s\S]*?)\n\}/);
      expect(ifaceMatch).not.toBeNull();
      const body = ifaceMatch![1];
      const memberNames = [...body.matchAll(/^\s+(?:readonly\s+)?(\w+)\s*[(<[:?]/gm)]
        .map((m) => m[1])
        .filter((n) => n !== undefined && n[0] === n[0].toLowerCase());
      const canonical = [
        "outputBuffer",
        "capture",
        "concat",
        "raw",
        "yield",
        "contentFor",
        "render",
      ];
      for (const name of canonical) {
        expect(memberNames, `missing "${name}" in virtualizer RenderContext`).toContain(name);
      }
      const named = memberNames.filter((n) => n !== undefined);
      for (const name of named) {
        expect(
          canonical,
          `extra "${name}" in virtualizer RenderContext not in TseRenderContext`,
        ).toContain(name);
      }
    });
  });

  describe("TseRenderContext method signatures on context param", () => {
    it("accepts context.capture/raw/yield calls", () => {
      const out = virtualizeTse(
        "<%= context.capture(() => {}) %><%= context.raw('hi') %><%= context.yield() %>",
      );
      expect(diagnose(out)).toEqual([]);
    });

    it("applies an operator after a bare yield to the layout's content", () => {
      for (const rest of ["+ nope", "|| nope", "?? nope", "? a : b"]) {
        expect(virtualizeTse(`<%= yield ${rest} %>`)).toContain(
          `_ob.append(await (context.yield() ${rest}));`,
        );
      }
      for (const [tag, emitted] of [
        ["yield as unknown", "context.yield() as unknown"],
        ["yield satisfies object", "context.yield() satisfies object"],
        ["yield instanceof Object", "context.yield() instanceof Object"],
        ['"a" in yield', '"a" in context.yield()'],
        ["(yield as unknown)", "(context.yield() as unknown)"],
        ["[yield as unknown, yield]", "[context.yield() as unknown, context.yield()]"],
        ['yield ("a") + yield("b")', 'context.yield(("a") + context.yield("b"))'],
        ['yield "a" + yield("b")', 'context.yield("a" + context.yield("b"))'],
        ["yield <Array<string>>nope", "context.yield(<Array<string>>nope)"],
        ["yield <string><unknown>nope", "context.yield(<string><unknown>nope)"],
        ["yield <() => void>nope", "context.yield(<() => void>nope)"],
        [
          "[...(function* () { yield /}/; yield 1 })(), yield]",
          "[...(function* () { yield /}/; yield 1 })(), context.yield()]",
        ],
      ]) {
        const out = virtualizeTse(`<%= ${tag} %>`);
        expect(out).toContain(`_ob.append(await (${emitted}));`);
        expect([tag, diagnose(out).filter((d) => /yield|'_'/.test(String(d)))]).toEqual([tag, []]);
      }
      expect(virtualizeTse("<%= yield in Object %>")).toContain("(context.yield() in Object)");
      expect(
        virtualizeTse("<% async function* f() { T(1, (i) => { %><%= yield %><% }) } %>"),
      ).toContain("context.yield()");
      const out = virtualizeTse('<%= yield name %><%= yield("a") + yield("b") %>');
      expect(out).toContain("_ob.append(await (context.yield(name)));");
      expect(out).toContain('_ob.append(await (context.yield("a") + context.yield("b")));');
    });

    const expectAppended = (tag: string, value: string): void => {
      for (const [open, append] of [
        ["<%=", "append"],
        ["<%==", "safeExprAppend"],
      ]) {
        const out = virtualizeTse(`${open} ${tag}%>`);
        expect(out).toContain(`_ob.${append}(await (${value}));`);
        expect(() => transpileTse(out)).not.toThrow();
      }
    };

    it("ends a line comment before the append's closing parenthesis", () => {
      expectAppended("name // c\n", "name // c\n");
      expectAppended("name; // c\n", "name // c\n");
      expectAppended('"http://x"\n', '"http://x"');
      expectAppended("`//${name}`\n", "`//${name}`");
      expectAppended("yield + nope // c\n", "context.yield() + nope // c\n");
    });

    it("reads a yield followed only by comments as a bare yield", () => {
      expectAppended("yield // c\n", "context.yield() // c\n");
      expectAppended("yield; // c\n", "context.yield() // c\n");
      expectAppended("yield /* c */ ", "context.yield() /* c */");
      expectAppended('yield "a" // c\n', 'context.yield("a") // c\n');
      expectAppended('yield ("a") // (c)\n', 'context.yield("a") // (c)\n');
      expectAppended('yield "http://x" ', 'context.yield("http://x")');
    });

    it("lets a line comment with no newline take the append's closing parenthesis", () => {
      for (const tag of ["name // c", "name // c;", "yield // c", 'yield "a" // c']) {
        expect(() => transpileTse(virtualizeTse(`<%= ${tag} %>`))).toThrow("')' expected.");
      }
    });

    it("keeps a property named yield", () => {
      expectAppended("take({ yield: nope }) ", "take({ yield: nope })");
      expectAppended("take({ yield: yield }) ", "take({ yield: context.yield() })");
      expectAppended("take({ yield, nope }) ", "take({ yield: context.yield(), nope })");
      expectAppended("take({ yield(a) { return a } }) ", "take({ yield(a) { return a } })");
      for (const tag of [
        "nope as { yield(): string }",
        "nope as { yield<T>(): T }",
        "nope as { yield() }",
        "nope as { yield }",
        "nope as { contentFor(a) }",
        "new (class { @dec<string>() contentFor(a) {} })()",
        "new (class { @dec<string>() yield() {} })()",
        "nope as { readonly yield: string }",
        "new (class { yield() { return 1 } })()",
        "new (class { contentFor(a) { return 1 } })()",
        "new (class { @dec contentFor(a) { return 1 } })()",
        "new (class { @dec(f(1)) contentFor(a) { return 1 } })()",
        "new (class { @(dec) contentFor(a) { return 1 } })()",
        "take({ yield<T>(a: T) { return a } })",
        "new (class { contentFor(a)\n { return 1 } })()",
      ]) {
        expectAppended(`${tag} `, tag);
      }
      expectAppended("a ? yield : b ", "a ? context.yield() : b");
    });

    it("keeps a flow read in a synchronous method as written", () => {
      for (const tag of [
        'take({ foo() { return contentFor("x") } })',
        'new (class { foo() { return contentFor("x") } })()',
      ]) {
        expectAppended(`${tag} `, tag);
      }
      expectAppended(
        'take({ foo() {}, a: contentFor("x") }) ',
        'take({ foo() {}, a: (await contentFor("x")) })',
      );
    });

    it("keeps the yield of an author's generator in an output tag", () => {
      const out = virtualizeTse(
        "<% async function* f(n) { %><%= (yield 1) + n %><%= yield 2 %><% } %><%= yield %>",
      );
      expect(out).toContain("(_tseU().v = ((yield 1) + n)");
      expect(out).toContain("(_tseU().v = (yield 2)");
      expect(out).toContain("_ob.append(await (context.yield()));");
      expect(() => transpileTse(out)).not.toThrow();
    });

    it("binds a bare yield to context.yield, with or without a section", () => {
      const out = virtualizeTse(
        '<main><%= yield %></main><%= yield "sidebar" %><%= yield("footer") %><%== yield %>',
      );
      expect(out).toContain("_ob.append(await (context.yield()));");
      expect(out).toContain('_ob.append(await (context.yield("sidebar")));');
      expect(out).toContain('_ob.append(await (context.yield("footer")));');
      expect(out).toContain("_ob.safeExprAppend(await (context.yield()));");
      expect(diagnose(out)).toEqual([]);
    });

    it("accepts context.concat and context.contentFor calls", () => {
      const out = virtualizeTse("<% context.concat('x'); context.contentFor('nav', () => {}); %>");
      expect(diagnose(out)).toEqual([]);
    });

    it("rejects calls on index-signature properties (unknown is not callable)", () => {
      const out = virtualizeTse("<%= context.nonExistentMethod() %>");
      const diags = diagnose(out);
      expect(diags.length).toBeGreaterThan(0);
      expect(diags.join("\n")).toMatch(/not callable|is of type 'unknown'/i);
    });
  });

  describe("view scope", () => {
    const scope = {
      view: "{ readingTime(this: { x: 1 }, words: number): string; posts: string[] }",
      locals: "{ post: { title: string | null } }",
    };

    it("declares each name the body references, not property names or bindings", () => {
      const out = virtualizeTse(
        "<% const n = 1 %><%= readingTime(n) %><%= f({ model: post }, (form) => form.x) %>",
        scope,
      );
      expect(out).toContain("  this: Assigned,");
      expect(out).toContain(
        '  let readingTime = __lookup("readingTime", true) as Scope<"readingTime">;',
      );
      expect(out).toContain('  let post = __lookup("post", true) as Scope<"post">;');
      expect(out).not.toContain('Scope<"n">');
      expect(out).not.toContain('Scope<"model">');
      expect(out).not.toContain('Scope<"x">');
    });

    it("binds a bare `locals` to the local of that name, not the parameter", () => {
      const named = { view: scope.view, locals: "{ locals: { groupName: string } }" };
      expect(diagnose(virtualizeTse("<%= locals.groupName.trim() %>", named))).toEqual([]);
      expect(diagnose(virtualizeTse("<%= locals.missing %>", named)).join("\n")).toMatch(
        /'missing' does not exist on type '\{ groupName: string; \}'/,
      );
      const strict = "<%# locals: (locals:) %><%! types: { locals: { groupName: string } } !%>";
      expect(diagnose(virtualizeTse(strict + "<%= locals.groupName.trim() %>", named))).toEqual([]);
    });

    it("types a helper call through the view, so its parameter types reach the checker", () => {
      const out = virtualizeTse("<p><%= readingTime(post.title) %></p>", scope);
      expect(diagnose(out).join("\n")).toMatch(
        /'string \| null' is not assignable to parameter of type 'number'/,
      );
      expect(diagnose(virtualizeTse("<%= readingTime(this.posts.length) %>", scope))).toEqual([]);
    });

    it("keeps every overload of a this-typed helper callable bare", () => {
      const overloaded = {
        view: `{ ${["a: string", "a: number, b: boolean", "a: 1, b: 2, c: 3", "a: [], b: [], c: [], d: []", "a: null"].map((params, i) => `tag(this: { x: 1 }, ${params}): ${i}`).join("; ")}; posts: string[] }`,
      };
      const calls = 'tag("p")|tag(2, true)|tag(1, 2, 3)|tag([], [], [], [])|tag(null)'.split("|");
      const body = calls.map((call, i) => `<% const r${i}: ${i} = ${call} %>`).join("");
      expect(diagnose(virtualizeTse(body + "<%= posts.length %>", overloaded))).toEqual([]);
      expect(diagnose(virtualizeTse("<%= tag(2) %>", overloaded))).not.toEqual([]);
      const single = diagnose(virtualizeTse("<%= readingTime(post.title) %>", scope)).join("\n");
      expect(single).not.toMatch(/No overload matches this call/);
    });

    it("leaves an unknown name `any` without strict locals and `never` with them", () => {
      expect(diagnose(virtualizeTse("<%= mystery.anything() %>", scope))).toEqual([]);
      const strict = virtualizeTse("<%# locals: () %><%= mystery.anything() %>", scope);
      expect(diagnose(strict).join("\n")).toMatch(/does not exist on type 'never'/);
    });

    it("types a local named like a global `any` with node's types loaded", () => {
      const typeRoots = [new URL("../../node_modules/@types", import.meta.url).pathname];
      const src = "<% for (const row of global) { %><%= row.title %><% } %><%= Math.max(1, 2) %>";
      const extraCompilerOptions = { types: ["node"], typeRoots };
      expect(diagnose(virtualizeTse(src, scope), { extraCompilerOptions })).toEqual([]);
      expect(diagnose(virtualizeTse("<%= Math.nope() %>", scope)).join("\n")).toMatch(/'nope'/);
    });

    it("makes an unknown name `never` once every render site is resolved", () => {
      const resolved = virtualizeTse("<%= psot.title %>", { ...scope, resolved: true });
      expect(resolved).toContain("      : never;");
      expect(diagnose(resolved).join("\n")).toMatch(/'title' does not exist on type 'never'/);
      expect(diagnose(virtualizeTse("<%= post.title %>", { ...scope, resolved: true }))).toEqual(
        [],
      );
    });

    it("maps each body line to the .tse line its node starts on", () => {
      const src = '<div id="<%= a %>">\n  <p>\n    <%= b %>\n  </p>\n<% if (c) {\n  d(); } %>';
      const { ts, mappings } = virtualizeTseWithDeltas(src, scope);
      const lines = ts.split("\n");
      const srcLineOf = (needle: string): number | undefined =>
        mappings.find((m) => lines[m.genLine].includes(needle))?.srcLine;
      expect(srcLineOf("_ob.append(await (a))")).toBe(0);
      expect(srcLineOf("_ob.append(await (b))")).toBe(2);
      expect(srcLineOf("if (c)")).toBe(4);
      expect(srcLineOf("d();")).toBe(5);
    });

    it("maps a one-character expression past the emitted append prefix", () => {
      const src = "<p><%= a %><%= b %><%= o %></p>";
      const { ts, mappings } = virtualizeTseWithDeltas(src, scope);
      const lines = ts.split("\n");
      for (const name of ["a", "b", "o"]) {
        const m = mappings.find((x) => lines[x.genLine].includes(`_ob.append(await (${name}))`))!;
        expect(lines[m.genLine].slice(m.genCol)).toBe(`${name}));`);
        expect(src[m.srcCol!]).toBe(name);
      }
    });

    it("maps a one-character expression past the emitted wait in an async function", () => {
      const block = "<% const g = () => { times(1, (i) => { %><%= later(i) %><% }) }; %>";
      for (const name of ["t", "s", "a"]) {
        const line = `<% async function f(${name}: number) { %><%= ${name} %><% } %>`;
        const { ts, mappings } = virtualizeTseWithDeltas(`${block}\n${line}`, scope);
        const lines = ts.split("\n");
        const m = mappings.find(
          (x) => x.srcLine === 1 && x.srcCol === line.indexOf(`<%= ${name}`) + "<%= ".length,
        )!;
        expect(lines[m.genLine]).toContain("_tseQ().t = (");
        expect(lines[m.genLine].slice(m.genCol)).toMatch(new RegExp(`^${name}\\W`));
        expect(lines[m.genLine].slice(0, m.genCol)).toMatch(/_ob\.append\(\(_tseQ\(\)\.t = \(\s*$/);
      }
    });

    it("maps a rewritten statement's columns past the inserted await and async", () => {
      const src =
        '<% foo(bad) %>\n<% contentFor("s", (i) => { %>x<% }) %>\n<% assetPath(bad2) // c %>\n<% turboX(bad3) %>';
      const waits =
        "<% const g = () => { times(1, () => { %><%= foo(1) %><% }) }; const h = g(); h.nope %>\n<% const k = g(); const l = 1; try { if (g()) { } } catch { k.nope2 } %>";
      const at = (line: string, needle: string, source = src) => {
        const { ts, mappings } = virtualizeTseWithDeltas(source, scope);
        const lines = ts.split("\n");
        const genLine = lines.findIndex((l) => l.includes(line));
        const genCol = lines[genLine].indexOf(needle);
        const m = mappings
          .filter((x) => x.genLine === genLine && x.genCol! <= genCol)
          .sort((x, y) => y.genCol! - x.genCol!)[0];
        return source.split("\n")[m.srcLine].slice(m.srcCol! + genCol - m.genCol!);
      };
      expect(at("await foo(bad)", "bad")).toMatch(/^bad\)/);
      expect(at("await assetPath(bad2)", "assetPath")).toMatch(/^assetPath\(bad2\)/);
      expect(at("await turboX(bad3)", "turboX")).toMatch(/^turboX\(bad3\)/);
      expect(at("await contentFor(", "(i) =>")).toMatch(/^\(i\) =>/);
      expect(at("await contentFor(", '"s"')).toMatch(/^"s"/);
      expect(at("h.nope", "nope", waits)).toMatch(/^nope %>/);
      expect(at("k.nope2", "nope2", waits)).toMatch(/^nope2 }/);
      const G = "<% const g = () => { times(1, () => { %><%= foo(1) %><% }) };\n";
      for (const body of [
        "const h = async () => { await later(1); await later(2); a.nope } %>",
        "const h = async () => { return await later(1) + a.nope } %>",
        "async function* h() { for await (const x of [1]) { yield x; a.nope } } %>",
        "async function* h() { const r = yield; const s = [yield 1, yield]; return r, a.nope } %>",
      ]) {
        expect(at("a.nope", "a.nope", G + body)).toBe(body.slice(body.indexOf("a.nope")));
      }
    });

    const expectColumn = (source: string, name: string): void => {
      const { ts, mappings } = virtualizeTseWithDeltas(source, scope);
      const lines = ts.split("\n");
      const word = new RegExp(`(?<![\\w$.])${name}(?![\\w$])`, "g");
      const srcLines = source.split("\n");
      const srcLine = srcLines.map((l) => l.search(word) !== -1).lastIndexOf(true);
      const srcCol = [...srcLines[srcLine].matchAll(word)].at(-1)!.index;
      const genLine = lines.map((l) => l.search(word) !== -1).lastIndexOf(true);
      const genCol = [...lines[genLine].matchAll(word)].at(-1)!.index;
      const m = mappings
        .filter((x) => x.genLine === genLine && x.genCol! <= genCol)
        .sort((x, y) => y.genCol! - x.genCol!)[0];
      expect([source, m.srcLine, m.srcCol! + genCol - m.genCol!]).toEqual([
        source,
        srcLine,
        srcCol,
      ]);
    };

    it("maps the columns beside a layout yield in an output tag", () => {
      const waits = "<% const g = () => { times(1, (i) => { %><%= later(i) %><% }) }; %>";
      for (const tag of [
        "take(yield, nope)",
        "take(nope, yield)",
        "take({ yield, nope })",
        "take({ nope, yield })",
        "take({ yield: yield, nope })",
        "take({ yield }, nope)",
        'take(yield("x"), nope)',
        'take(yield ("x"), nope)',
        "take(yield, yield, nope)",
        'take(yield("a"), nope, yield)',
        'yield("a") + yield("b") + nope',
        "yield + nope",
        "yield || nope",
        "(yield).length + nope",
        "take(yield,\n  nope)",
        "take(a,\n  yield, nope)",
        "take(a,\n  nope, yield)",
        "a\n + yield + nope",
        "take(yield, await nope)",
        "take(await a, yield, nope)",
        'take(await a(yield("x")), await(nope))',
        "take(await a,\n  yield, nope)",
        'take(contentFor("x"), yield, nope)',
        "yield(nope)",
        "yield nope",
        'yield(contentFor("x"), nope)',
        'yield(a || yield("b"), nope)',
        'yield ("a") + yield("b") + nope',
        'yield (("a") + nope)',
        'yield "a" + yield("b") + nope',
        "yield(\n  nope)",
        "yield(\n  nope\n)",
        "yield\n  nope",
        "yield\n(\n  nope)",
        "yield\n(nope)",
        "yield\n  (f(nope))",
        "yield\n((nope))",
        'yield\n("a", nope)',
        'yield\n("a") + nope',
        "yield <Array<string>>nope",
        "yield(a,\n  nope)",
        "yield(a,\n  yield, nope)",
      ]) {
        for (const first of [waits, "<% const g = 1; %>"]) {
          expectColumn(`${first}\n<p><%= ${tag} %></p>`, "nope");
          expectColumn(`${first}\n<% async function f() { %><%== ${tag} %><% } %>`, "nope");
          expectColumn(`${first}\n<% T(1, () => { %><%= ${tag} %><% }) %>`, "nope");
        }
      }
      expectColumn("<%= yield(e) %>", "e");
      expectColumn("<% async function* f() { %><%= take(yield 1, nope) %><% } %>", "nope");
      expectColumn(`${waits}<% async function* f() { %><%= take(yield 1, nope) %><% } %>`, "nope");
    });

    it("maps a shorthand yield's key and its call to the name", () => {
      for (const tag of [
        "take({ yield })",
        "take({ yield, a })",
        "take({ a, yield })",
        "take(b,\n  { yield })",
      ]) {
        const source = `<%= ${tag} %>`;
        const { ts: out, mappings } = virtualizeTseWithDeltas(source, scope);
        const sf = ts.createSourceFile("t.ts", out, ts.ScriptTarget.ESNext, true);
        const lines = tseLines(mappings);
        const name = source.split("\n").at(-1)!.indexOf("yield");
        const spans: number[][] = [];
        const visit = (node: ts.Node): void => {
          if (ts.isPropertyAssignment(node) && node.initializer.getText(sf) === "context.yield()") {
            for (const part of [node.name, node.initializer]) {
              spans.push(
                [part.getStart(sf), part.getEnd()].map(
                  (pos) => tsePosition(lines, sf.getLineAndCharacterOfPosition(pos))!.character,
                ),
              );
            }
          }
          ts.forEachChild(node, visit);
        };
        visit(sf);
        expect([tag, spans]).toEqual([
          tag,
          [
            [name, name + 5],
            [name, name + 5],
          ],
        ]);
      }
    });

    it("ends a layout yield's span at the end of its section", () => {
      for (const [tag, spanned] of [
        ['yield\n contentFor("x") + nope', '\n contentFor("x") + nope'],
        ['yield\n nope + yield("b")', '\n nope + yield("b")'],
        ['yield "a" +\n yield("b")', '"a" +\n yield("b")'],
        ['yield "a" +\n b +\n f(nope)', '"a" +\n b +\n f(nope)'],
        ["yield nope", "nope"],
        ["yield nope // nope\n", "nope"],
        ["yield // c\n", "yield"],
        ['yield "a" +\n nope // c\n', '"a" +\n nope'],
        ['yield(\n f("x")) // c\n', '\n f("x"))'],
        ['yield(\n f("x"))', '\n f("x"))'],
        ["yield(\n nope\n)", "\n nope\n)"],
        ['yield\n ("a", nope)', '\n ("a", nope)'],
      ]) {
        const source = `<%= ${tag} %>`;
        const { ts: out, mappings } = virtualizeTseWithDeltas(source, scope);
        const sf = ts.createSourceFile("t.ts", out, ts.ScriptTarget.ESNext, true);
        const lines = tseLines(mappings);
        const offset = (pos: number): number => {
          const at = tsePosition(lines, sf.getLineAndCharacterOfPosition(pos))!;
          const before = source.split("\n").slice(0, at.line);
          return before.reduce((sum, line) => sum + line.length + 1, at.character);
        };
        const spans: string[] = [];
        const visit = (node: ts.Node): void => {
          if (ts.isCallExpression(node) && node.expression.getText(sf) === "context.yield") {
            spans.push(source.slice(offset(node.getStart(sf)), offset(node.getEnd())));
          }
          ts.forEachChild(node, visit);
        };
        visit(sf);
        expect([tag, spans[0]]).toEqual([tag, spanned]);
      }
    });

    it("maps an output's columns past the waits inserted after an await", () => {
      const waits = "<% const g = () => { times(1, (i) => { %><%= later(i) %><% }) }; %>";
      for (const first of [waits, "<% const g = 1; %>"]) {
        for (const [line, name] of [
          ["<% async function f() { %><%= await take(nope) %><% } %>", "nope"],
          ["<% async function f() { %><%= take(await a(1), await b(nope)) %><% } %>", "nope"],
          ["<% async function f(n: any) { %><%= (await n).x + await nope %><% } %>", "nope"],
          ["<% async function f(n: any) { %><%== await n + nope %><% } %>", "nope"],
          ["<% async function f(n: any) { %><%= await n + z %><% } %>", "z"],
          ["<% async function f() { %><%= await(take(nope)) %><% } %>", "nope"],
          ["<% async function f() { %><%= await\ttake(nope) %><% } %>", "nope"],
          ["<% async function f() { %><%= await/* c */take(nope) %><% } %>", "nope"],
          ["<% async function f() { %><%= await /* c */ take(await(nope)) %><% } %>", "nope"],
          ["<% async function f() { %><%= await\n take(nope) %><% } %>", "nope"],
          ["<% async function f() { %><%= a(b, await(nope)) %><% } %>", "nope"],
          ["<% async function f() { %><%= await(b) + await(nope) %><% } %>", "nope"],
          ["<% async function f() { %><%= a(await b, await(take(nope))) %><% } %>", "nope"],
          ["<% async function f() { %><%= a(await(b), await(c), nope) %><% } %>", "nope"],
          ["<% async function* f() { return await(take(nope)) %>x<% } %>", "nope"],
          ["<% async function f() { %>x<% return await(nope) } %>", "nope"],
          ["<% async function f() { const q = await(nope); %>x<% } %>", "nope"],
          ["<% async function f() { %><%= b || await(nope) %><% } %>", "nope"],
          [
            "<% async function f() { %><%= await a(async () => { await(b); return await(nope) }) %><% } %>",
            "nope",
          ],
          ["<%= await(T(1, () => { %>x<% }, nope)) %>", "nope"],
          ["<%= await(T(nope, () => { %>x<% })) %>", "nope"],
          ["<% async function f() { await(take(nope)) %>x<% } %>", "nope"],
          ["<% async function f(n: any) { %><%= (await n, t) %><% } %>", "t"],
          ["<% async function f(n: any) { %><%= t %><% } %>", "t"],
          [
            "<% async function f(n: any) { %><%= await take(n,\n  (await n) + nope) %><% } %>",
            "nope",
          ],
          [
            "<% async function f() { %><%= a(b(1, () => { %>x<% }), await c, nope) %><% } %>",
            "nope",
          ],
        ]) {
          expectColumn(`${first}\n${line}`, name);
        }
      }
    });

    it("maps a yielded section to its column inside the tag", () => {
      const src = '<p><%= yield("sidebar") %></p>';
      const { ts, mappings } = virtualizeTseWithDeltas(src, scope);
      const lines = ts.split("\n");
      const m = mappings.find((x) => lines[x.genLine].includes("context.yield"))!;
      expect(lines[m.genLine].slice(m.genCol)).toMatch(/^"sidebar"/);
      expect(src.slice(m.srcCol)).toMatch(/^"sidebar"/);
      const end = mappings.filter((x) => x.genLine === m.genLine).at(-1)!;
      expect(src.slice(m.srcCol, end.srcCol)).toBe('"sidebar"');
      expect(lines[m.genLine].slice(m.genCol, end.genCol)).toBe('"sidebar"');
    });
  });
});

describe("virtualizeTse free-name lookup", () => {
  const scope = { view: "{}" };
  const lookups = (source: string): string[] =>
    [
      ...virtualizeTse(source, scope).matchAll(
        /^ {2}let (\w+) = __lookup\(("\w+"(?:, true)?)\)/gmu,
      ),
    ].map((m) => `${m[1]}:${m[2]}`);
  const run = async (
    source: string,
    view: object = {},
    compiled = virtualizeTse(source, scope),
  ): Promise<string> => {
    const { outputText } = transpileTse(compiled);
    const exports: { default?: (...a: unknown[]) => Promise<unknown> } = {};
    const modules: Record<string, unknown> = {
      "@blazetrails/actionview": { TopLevel: {} },
      "@blazetrails/activesupport": { htmlSafe: (s: string) => s },
      "@blazetrails/ruby-compat": RubyCompat,
    };
    new Function("exports", "require", outputText)(exports, (id: string) => modules[id]);
    const out: string[] = [];
    const context = Object.assign(Object.create(view), {
      outputBuffer: {
        append(v: unknown) {
          out.push(String(v));
        },
        safeAppend(v: unknown) {
          out.push(String(v));
        },
        toString: () => out.join(""),
      },
    });
    await exports.default!.call(context, context, {});
    return out.join("");
  };

  it("waits for a block at the end of an async function, and raises its error there", async () => {
    const helpers =
      "<% const later = async (n) => n; const fail = async () => { throw new Error('boom') }; const times = (n, block) => { for (let i = 0; i < n; i++) block(i); return 'T' }; const raises = (block) => { block(); throw new Error('helper') }; %>";
    const sync = "<% const g = (v) => { times(1, () => { %><%= v() %><% }) }; %>";
    for (const [body, out] of [
      [
        "async function f() { try { g(() => later(1)); return 7 } finally { times(1, (i) => { %>[<%= later(i) %>]<% }) } } %><%= await f() %>",
        "1[0]7",
      ],
      [
        "async function f() { try { return 7 } finally { %><%= times(1, (i) => { %>[<%= later(i) %>]<% }) %><% } } %><%= await f() %>",
        "[0]T7",
      ],
      ["class K { async m() { g(() => later(1)); return 7 } } %><%= await new K().m() %>", "17"],
      [
        "async function f() { g(fail); return 7 } try { await f(); %>no<% } catch (e) { %><%= e.message %><% } %>",
        "boom",
      ],
      [
        "async function f() { g(fail); throw new Error('own') } try { await f(); %>no<% } catch (e) { %><%= e.message %><% } %>",
        "boom",
      ],
      [
        "async function f() { %><%= raises(() => { %><%= fail() %><% }) %><% } try { await f(); %>no<% } catch (e) { %><%= e.message %><% } %>",
        "helper",
      ],
      [
        "async function f() { try { return 7 } finally { [1, 2].forEach((i) => { %>(<%= later(i) %>)<% }) } } %><%= await f() %>",
        "(1)(2)7",
      ],
    ]) {
      expect([body, await run(`${helpers}${sync}<% ${body}`)]).toEqual([body, out]);
    }
  });

  it("keeps an undefined answer where it waits for a block or a value", async () => {
    const helpers =
      "<% const later = async (n) => n; const U = (n, block) => { for (let i = 0; i < n; i++) block(i) }; const A = async (n, block) => { for (let i = 0; i < n; i++) await block(i) }; %>";
    const sync = "<% const g = () => { U(1, () => { %><%= later(1) %><% }) }; %>";
    const imports =
      'import { block as _tseBlock, getAsyncContext as _tseContext } from "@blazetrails/ruby-compat";\n';
    for (const first of [helpers, `${helpers}${sync}`]) {
      for (const [body, out] of [
        ["<%= U(1, (i) => { %>x<%= later(i) %><% }) %>", "x0undefined"],
        ["<%= A(1, (i) => { %>x<%= later(i) %><% }) %>", "x0undefined"],
        [
          "<% async function f() { const q = U(1, (i) => { %>x<%= later(i) %><% }); return typeof q } %><%= await f() %>",
          "x0undefined",
        ],
        [
          "<% async function f() { const q = A(1, (i) => { %>x<%= later(i) %><% }); return typeof q } %><%= await f() %>",
          "x0undefined",
        ],
        [
          "<% async function f() { %><%= U(1, (i) => { %>x<%= later(i) %><% }) %><% } %><% await f() %>",
          "x0undefined",
        ],
        [
          "<% async function f() { %><%= undefined %><%= [][0] %><% } %><% await f() %>",
          "undefinedundefined",
        ],
        ["<% async function f() { %><%= null %>|<%= 0 %><% } %><% await f() %>", "null|0"],
      ]) {
        const source = `${first}${body}`;
        expect([body, await run(source)]).toEqual([body, out]);
        expect([
          body,
          await run(source, {}, `${imports}${compileJs(source, { async: true }).code}`),
        ]).toEqual([body, out]);
      }
    }
  });

  it("does not look up a block parameter or a const declared in a code tag", () => {
    expect(lookups("<% [1].forEach((n) => { %><%= n %><% }) %>")).toEqual([]);
    expect(lookups("<% { const inner = 1; %><%= inner %><% } %>")).toEqual([]);
  });

  it("does not look up a var hoisted out of a nested block or a named function expression", () => {
    expect(lookups("<% if (true) { var v = 1; } %><%= v %>")).toEqual([]);
    expect(lookups("<% const f = function g() { return g; }; %>")).toEqual([]);
  });

  it("binds every free name without raising at the header", () => {
    expect(lookups("<%= secret %>")).toEqual(['secret:"secret", true']);
  });

  it("raises ReferenceError when an undeclared name is used", async () => {
    await expect(run("<%= doesnt_exist.name %>")).rejects.toThrow(
      new ReferenceError("doesnt_exist is not defined"),
    );
    await expect(run("<%= typeof secret %><%= secret %>")).rejects.toThrow(
      new ReferenceError("secret is not defined"),
    );
    for (const use of ['x ?? "d"', 'x || ""', "!x", "x == null", "x ? 1 : 2", "{ x }"]) {
      await expect(run(`<%= ${use} %>`)).rejects.toThrow(new ReferenceError("x is not defined"));
    }
  });

  it("reads an undeclared name under typeof as undefined", async () => {
    expect(await run("<%= typeof secret %>")).toBe("undefined");
    expect(
      await run('<%= typeof secret !== "undefined" && secret != null ? secret : "one" %>'),
    ).toBe("one");
  });

  it("reads a name the template assigns from its binding", async () => {
    expect(await run("<% x = 1 %><%= x %>")).toBe("1");
  });

  it("raises for a read before the template's first assignment of the name", async () => {
    await expect(run("<%= x %><% x = 1 %>")).rejects.toThrow(
      new ReferenceError("x is not defined"),
    );
  });

  it("reads a parenthesized typeof operand as undefined", async () => {
    expect(await run("<%= typeof (secret) %>")).toBe("undefined");
  });

  it("raises only where the undeclared name is reached", async () => {
    expect(
      await run('<%= (() => { try { return customer.name; } catch { return "Anonymous"; } })() %>'),
    ).toBe("Anonymous");
  });
});
