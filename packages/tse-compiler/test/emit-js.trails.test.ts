import { block, getAsyncContext, rbBlockGivenP } from "@blazetrails/ruby-compat";
import ts from "typescript-5";
import { describe, expect, it } from "vitest";
import { BLOCK_MARK, compileJs, CONTEXT } from "../lib/emit-js.js";
import { TseSyntaxError } from "../lib/lexer.js";
import { LocalsSignatureError, parseLocalsSignature } from "../lib/parse-locals.js";
import { parse } from "../lib/parser.js";

const code = (src: string) => compileJs(src, { async: true }).code;

async function run(src: string, locals: Record<string, unknown>): Promise<string> {
  const scope: Record<string, unknown> = {
    [BLOCK_MARK]: block,
    [CONTEXT]: getAsyncContext,
    ...locals,
  };
  const { outputText, diagnostics } = ts.transpileModule(code(src), {
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
    reportDiagnostics: true,
  });
  expect(diagnostics?.map(({ messageText }) => messageText)).toEqual([]);
  const body = `"use strict"; ${outputText.replace(/^export default /m, "return ")}`;
  const names = Object.keys(scope);
  const render = new Function(...names, body)(...names.map((n) => scope[n])) as (
    context: unknown,
    locals: unknown,
  ) => Promise<{ toString(): string }>;
  let out = "";
  const outputBuffer = {
    safeAppend: (v: unknown) => (out += String(v)),
    append: (v: unknown) => (out += String(v)),
    safeExprAppend: (v: unknown) => (out += String(v)),
  };
  await render({ outputBuffer }, {});
  return out;
}

describe("awaited <% %> block helpers", () => {
  it("awaits a capture helper that opens a block, and makes its block async", () => {
    expect(code('<% contentFor("s", () => { %>x<% }) %>')).toContain(
      'await contentFor("s", _tseBlock(async () => {',
    );
    expect(code("<% await cache(k, {}, () => { %>x<% }) %>")).toContain(
      "await cache(k, {}, _tseBlock(async () => {",
    );
  });

  it("awaits a context. or this. receiver's capture helper", () => {
    expect(code('<% context.contentFor("s", () => { %>x<% }) %>')).toContain(
      'await context.contentFor("s", _tseBlock(async () => {',
    );
    expect(code('<% this.provide("s", () => { %>x<% }) %>')).toContain(
      'await this.provide("s", _tseBlock(async () => {',
    );
  });

  it("leaves a chained call's block alone", async () => {
    const entries = (a: unknown[]) => a;
    expect(
      await run("<% entries([0, 1]).forEach((i) => { %><li><%= i %></li><% }) %>END", { entries }),
    ).toBe("<li>0</li><li>1</li>END");
  });

  it("compiles a function block", () => {
    expect(() => code("<% times(2, function (i) { %>x<% }) %>")).not.toThrow();
    expect(() => code('<% contentFor("s", function () { %>x<% }) %>')).not.toThrow();
  });

  it("awaits a capture helper's function block as an async function, once", () => {
    expect(code('<% contentFor("s", function () { %>x<% }) %>')).toContain(
      'await contentFor("s", async function () {',
    );
    expect(code('<% contentFor("s", async function () { %>x<% }) %>')).toContain(
      'await contentFor("s", async function () {',
    );
    expect(code("<% await capture(async function () { %>x<% }) %>")).not.toContain("async async");
  });

  it("skips parentheses inside a string when finding the block's call", () => {
    expect(code('<% contentFor("a)", () => { %>x<% }) %>')).toContain(
      'await contentFor("a)", _tseBlock(async () => {',
    );
  });

  it("awaits a whole-statement call that opens no block", () => {
    expect(code('<% provide("t", "v") %>')).toContain('await provide("t", "v")');
    expect(code('<% provide("t", "v") // note %>')).toContain('await provide("t", "v")');
    expect(code("<% turboExemptsPageFromCache() %>")).toContain(
      "await turboExemptsPageFromCache()",
    );
    expect(code('<% provide("a", 1); provide("b", 2) %>')).toContain(
      'await provide("a", 1); await provide("b", 2)',
    );
    expect(code("<% const a = f() %>")).not.toContain("await");
    expect(code("<% f().g = 1 %>")).not.toContain("await");
  });

  it("orders a whole-statement async call's output before what follows", async () => {
    const provide = async () => {
      await Promise.resolve();
    };
    expect(await run("<% provide() %>A<%= 1 %>", { provide })).toBe("A1");
  });

  it("renders a synchronous helper's block in order", async () => {
    const times = (n: number, block: (i: number) => unknown) => {
      for (let i = 0; i < n; i++) block(i);
    };
    const note = () => undefined;
    expect(await run("<% times(2, (i) => { %><li><%= i %></li><% }) %>END", { times })).toBe(
      "<li>0</li><li>1</li>END",
    );
    expect(
      await run(
        "<% times(2, (i) => { %><p><% note(); [1, 2].forEach((x) => { %><b><%= i * x %></b><% }) %></p><% }) %>END",
        { times, note },
      ),
    ).toBe("<p><b>0</b><b>0</b></p><p><b>1</b><b>2</b></p>END");
  });

  it("finishes a yielded block before the helper writes after it", async () => {
    const parts: unknown[] = [];
    const wrap = (block: () => unknown) => {
      parts.push("open");
      block();
      parts.push("close");
    };
    const mark = (value: unknown) => void parts.push(value);
    await run("<% wrap(() => { %><%= mark(1) %><%= mark(2) %><% }) %>", { wrap, mark });
    expect(parts).toEqual(["open", 1, 2, "close"]);
  });

  it("awaits what a block's body answers for a helper that awaits its block", async () => {
    const wrap = async (block: () => unknown) => void (await block());
    const later = async (value: string) => value;
    expect(
      await run(
        '<% wrap(() => { %><%= later("a") %><% ["b", "c"].forEach((x) => { %><%= later(x) %><% }) %>d<% }) %>END',
        { wrap, later },
      ),
    ).toBe("abcdEND");
  });

  it("runs what follows a closing brace in the same tag, in order", async () => {
    const log: string[] = [];
    const later = async (name: string) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      log.push(name);
    };
    const contentFor = async (name: string, block: () => unknown) => {
      await block();
      await later(name);
    };
    expect(
      await run(
        '<% const sep = ","; xs.forEach((x) => { %><%= x + sep %><% }); done("each") %>END',
        { xs: [1, 2], done: later },
      ),
    ).toBe("1,2,END");
    expect(
      await run('<% contentFor("s", () => { %>q<% }); provide("a") %>END', {
        contentFor,
        provide: later,
      }),
    ).toBe("qEND");
    expect(
      await run('<% if (yes) { %>a<% } provide("b") %>END', { yes: true, provide: later }),
    ).toBe("aEND");
    expect(log).toEqual(["each", "s", "a", "b"]);
  });

  it("keeps to a synchronous function that a tag opened around another", async () => {
    const src =
      "<% [1, 2].map((x) => { [3].map((y) => { %><%= x + y %><% }); note(x) %>|<% }) %>END";
    expect(await run(src, { note: () => {} })).toBe("4|5|END");
  });

  it("renders a <%= %> block inside a synchronous helper's block in order", async () => {
    const li = (block: () => unknown) => {
      block();
      return "";
    };
    const src = "<% times(2, (i) => { %>(<%= li(() => { %><%= i %><% }) %>)<% }) %>END";
    const times = (n: number, block: (i: number) => unknown) => {
      for (let i = 0; i < n; i++) block(i);
    };
    expect(await run(src, { times, li })).toBe("(0)(1)END");
  });

  it("marks a <% %> tag's block as a Ruby block", async () => {
    const given: boolean[] = [];
    const frame = (...args: unknown[]) => {
      given.push(rbBlockGivenP(args.at(-1)));
      return (args.at(-1) as () => unknown)();
    };
    expect(await run('<% frame("a", () => { %>z<% }) %>END', { frame })).toBe("zEND");
    expect(given).toEqual([true]);
  });

  it("raises a forEach body's error from the render", async () => {
    const wrap = async (block: () => unknown) => void (await block());
    const fail = () => {
      throw new Error("boom");
    };
    await expect(
      run("<% wrap(() => { %><% [1, 2].forEach((x) => { %><%= fail() %><% }) %><% }) %>", {
        wrap,
        fail,
      }),
    ).rejects.toThrow("boom");
  });

  it("awaits each statement of a tag that separates them by line breaks", async () => {
    expect(code('<%\n provide("a", 1)\n provide("b", 2)\n %>')).toContain(
      'await provide("a", 1)\n await provide("b", 2)',
    );
    expect(code('<%\n // note\n provide("a",\n 1) // two\n provide("b", 2)\n %>')).toContain(
      'await provide("a",\n 1) // two\n await provide("b", 2)',
    );
    expect(code("<% const x = a ||\n b()\n .c() %>")).not.toContain("await");
    expect(code("<% if (a)\n b()\n else\n c() %>")).toContain("await b()\n else\n await c()");
    const calls: string[] = [];
    const provide = async (name: string) => {
      await Promise.resolve();
      calls.push(name);
    };
    const seen = () => calls.join();
    expect(await run('<%\n provide("a")\n provide("b")\n %><%= seen() %>', { provide, seen })).toBe(
      "a,b",
    );
  });

  it("awaits the statements ahead of a block opener, and the block call", async () => {
    expect(code('<% provide("a", 1); contentFor("s", () => { %>x<% }) %>')).toContain(
      'await provide("a", 1); await contentFor("s", _tseBlock(async () => {',
    );
    const store: string[] = [];
    const provide = async (name: string) => {
      await Promise.resolve();
      store.push(name);
    };
    const contentFor = async (name: string, block: () => unknown) => {
      await block();
      store.push(name);
    };
    const seen = () => store.join();
    expect(
      await run('<% provide("a"); contentFor("s", () => { %>x<% }) %><%= seen() %>', {
        provide,
        contentFor,
        seen,
      }),
    ).toBe("xa,s");
  });
});

describe("a block passed to a synchronous helper", () => {
  const times = (n: number, block: (i: number) => unknown) => {
    for (let i = 0; i < n; i++) block(i);
    return "";
  };
  const fail = async () => {
    throw new Error("boom");
  };
  const later = (value: unknown) => new Promise((done) => setTimeout(() => done(value), 5));

  it("raises the block's error from the render", async () => {
    const locals = { times, fail };
    await expect(run("<% times(1, () => { %><%= fail() %><% }) %>END", locals)).rejects.toThrow(
      "boom",
    );
    await expect(run("<%= times(1, () => { %><%= fail() %><% }) %>END", locals)).rejects.toThrow(
      "boom",
    );
  });

  it("loses no output that arrives after the helper returns", async () => {
    const locals = { times, later };
    const body = '() => { %>a<%= later("L") %>b<% }';
    expect(await run(`<% times(2, ${body}) %>END`, locals)).toBe("aaLbLbEND");
    expect(await run(`<%= times(2, ${body}) %>END`, locals)).toBe("aaLbLbEND");
  });

  it("raises the helper's own error, and owns its block's", async () => {
    const throwsAfter = (block: () => unknown) => {
      block();
      throw new Error("helper");
    };
    const unhandled: unknown[] = [];
    const listen = (error: unknown) => void unhandled.push(error);
    type Listen = (event: "unhandledRejection", listener: typeof listen) => void;
    const { process } = globalThis as unknown as { process: { on: Listen; off: Listen } };
    process.on("unhandledRejection", listen);
    try {
      for (const tag of ["<%", "<%="]) {
        const src = `${tag} throwsAfter(() => { %><%= fail() %><% }) %>`;
        await expect(run(src, { throwsAfter, fail })).rejects.toThrow("helper");
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", listen);
    }
  });

  it("keeps synchronous blocks in order", async () => {
    expect(await run("<%= times(2, (i) => { %>a<%= i %>b<% }) %>END", { times })).toBe("a0ba1bEND");
    expect(
      await run("<% times(2, () => { %>(<% times(2, (j) => { %><%= j %><% }) %>)<% }) %>", {
        times,
      }),
    ).toBe("(01)(01)");
  });

  it("leaves an error to the async helper that rescues it", async () => {
    const rescue = async (block: () => unknown) => {
      try {
        await block();
      } catch {
        return;
      }
    };
    expect(await run("<% rescue(() => { %><%= fail() %><% }) %>END", { rescue, fail })).toBe("END");
    expect(
      await run("<% rescue(() => {}); await rescue(() => { %><%= fail() %><% }) %>END", {
        rescue,
        fail,
      }),
    ).toBe("END");
    const answers = async (block: () => unknown) => (await rescue(block), "R");
    for (const call of ["answers", "await answers", "await o.answers"]) {
      expect(
        await run(`<%= ${call}(() => { %>x<%= fail() %><% }) %>END`, {
          answers,
          o: { answers },
          fail,
        }),
      ).toBe("xREND");
    }
    for (const [open, close] of [
      ["no || await answers(", ")"],
      ["raw(await o.answers(", "))"],
    ]) {
      expect(
        await run(`<%= ${open}() => { %>x<%= fail() %><% }${close} %>END`, {
          answers,
          o: { answers },
          raw: (value: unknown) => value,
          no: false,
          fail,
        }),
      ).toBe("xREND");
    }
  });
});

describe("statements after a block opener in its tag", () => {
  it("runs them at the start of the block", async () => {
    const later = async (value: unknown) => value;
    const times = async (n: number, block: (i: number) => unknown) => {
      for (let i = 0; i < n; i++) await block(i);
    };
    const xs = [1, 2, 3];
    expect(
      await run("<% xs.forEach((x) => { if (x == 1) return; %><%= later(x) %><% }) %>END", {
        xs,
        later,
      }),
    ).toBe("23END");
    expect(
      await run("<% times(2, (i) => {\n const y = i + 1;\n %><%= later(y) %><% }) %>END", {
        times,
        later,
      }),
    ).toBe("12END");
  });
});

describe("blocks opened or closed together in one tag", () => {
  const locals = {
    xs: [1, 2],
    yes: true,
    done: () => {},
    li: async (block: () => unknown) => (await block(), "L"),
    later: async (value: unknown) => value,
    times: (n: number, block: (i: number) => unknown) => {
      for (let i = 0; i < n; i++) block(i);
    },
    atimes: async (n: number, block: (i: number) => unknown) => {
      for (let i = 0; i < n; i++) await block(i);
    },
  };

  it.each([
    ["<% xs.forEach((x) => { xs.forEach((y) => { %><%= later(y) %><% }) }) %>", "1212"],
    ["<% xs.forEach((x) => { times(2, (i) => { %><%= x %><% }) }) %>", "1122"],
    ["<% times(1, () => { times(2, (j) => { %><%= j %><% })\n}) %>", "01"],
    ["<% atimes(2, () => { atimes(2, (j) => { %><%= later(j) %><% }); }); done() %>", "0101"],
    ["<% times(3, (x) => { %><% if (x > 1) { %><%= x %><% } }) %>", "2"],
    ["<% xs.forEach((x) => { %><% if (x > 1) { %><%= later(x) %><% } }) %>", "2"],
    ["<% if (yes) { times(2, (i) => { %><%= later(i) %><% }) } %>", "01"],
    ["<% if (!yes) { %>n<% } else { xs.forEach((x) => { %><%= later(x) %><% }) } %>", "12"],
    ["<% if (yes) { done() } xs.forEach((x) => { %><%= later(x) %><% }) %>", "12"],
    ["<% try { %>a<% } finally { } atimes(2, (i) => { %><%= later(i) %><% }) %>", "a01"],
    ["<% switch (1) { case 1: { atimes(2, (i) => { %><%= later(i) %><% }) } } %>", "01"],
    ["<% { atimes(2, (i) => { %><%= later(i) %><% }) } %>", "01"],
    ["<% atimes(1, () => { %>a<% })\n{ %>b<% } %>", "ab"],
    ["<%= li(() => { times(2, (i) => { %>q<% }) }) %>", "qqL"],
    ["<%= li(() => { atimes(2, (i) => { %><%= later(i) %><% }) }) %>", "01L"],
    ["<%= li(() => { const z = 3; atimes(1, () => { %><%= z %><% }); }) %>", "3L"],
    ["<%= li(() => { const z = 1; %><%= z %><% }) %>", "1L"],
    ["<%= li(() => { done(); %><%= later(2) %><% }) %>", "2L"],
    ["<%= li(() => { if (yes) { done() } %>a<% }) %>", "aL"],
    ["<% ((o) => o.a())({ a: () => { %>y<% }, b: 1 }) %>", "y"],
  ])("%s", async (src, html) => {
    expect(await run(`${src}END`, locals)).toBe(`${html}END`);
  });
});

describe("a block call inside a larger expression", () => {
  const later = (value: unknown) => new Promise((resolve) => setTimeout(resolve, 1, value));
  const times = (n: number, block: (i: number) => unknown) => {
    for (let i = 0; i < n; i++) block(i);
    return "T";
  };
  const atimes = async (n: number, block: (i: number) => unknown) => {
    for (let i = 0; i < n; i++) await block(i);
    return "A";
  };
  const fail = () => Promise.reject(new Error("boom"));
  const view = { times, atimes, self: () => view };
  const locals = {
    yes: true,
    no: false,
    xs: [1, 2, 3],
    later,
    times,
    atimes,
    fail,
    view,
    li: async (block: () => unknown) => (await block(), "L"),
    raw: (value: unknown) => value,
    two: async (a: () => unknown, b: () => unknown) => (await a(), await b(), "2"),
    f: (o: Record<string, () => unknown>) => Object.values(o).map((block) => block()).length,
    af: async (o: Record<string, () => unknown>) => (await o.a(), await o.b(), "F"),
    pick: (xs: number[], block: (x: number) => unknown) => xs.filter((x) => block(x) === true),
    rescue: (block: () => unknown) => {
      try {
        block();
      } catch {
        return "R";
      }
      return "";
    },
    throwsNow: () => {
      throw new Error("now");
    },
    done: () => {},
    none: null,
    id: (value: unknown) => value,
    val: (block: () => unknown) => block(),
    Foo: class {
      constructor(readonly block?: () => unknown) {
        block?.();
      }
      times = times;
      atimes = atimes;
    },
  };
  const X = "() => { %>x<% }";
  const T = `times(1, ${X})`;
  const L = "(i) => { %><%= later(i) %><% }";

  it.each([
    [`<% const h = times(2, ${L}) %>|<%= h %>`, "01|T"],
    [`<% const h = atimes(2, ${L}) %>|<%= h.length %><%= h %>`, "01|1A"],
    [`<% yes && atimes(2, ${L}) %>`, "01"],
    [`<% view\n  .self()\n  .atimes(2, ${L}) %>`, "01"],
    [`<% view.atimes(2, function (i) { %><%= later(i) %><% }) %>`, "01"],
    ["<% af({ a: () => { %><%= later(1) %><% }, b: () => { %>b<% } }) %>", "1b"],
    ["<% raw(two(() => { %><%= later(1) %><% }, () => { %><%= later(2) %><% })) %>", "12"],
    [`<% if (yes) atimes(2, ${L}) %><% else done() %>`, "01"],
    [`<% if (yes) xs.forEach(${L}) %>`, "123"],
    [`<% switch (1) { case 1: atimes(2, ${L}) } %>`, "01"],
    [`<% if (yes) { return atimes(2, ${L}) } %>x`, "01"],
    [`<% if (view.atimes(2, ${L}) === "A") { %>y<% } %>`, "01y"],
    [`<% const h = raw(atimes(2, ${L})) + times(1, ${L}) %>|<%= h %>`, "010|AT"],
    [`<%= raw(atimes(2, ${L})) %>`, "01A"],
    [`<%= raw(await atimes(2, ${L})) %>`, "01A"],
    [`<%= li(() => { %><% const h = atimes(2, ${L}) %><%= h %><% }) %>`, "01AL"],
    [`<% atimes(2, (j) => { %>(<% const h = view.atimes(2, ${L}) %>)<% }) %>`, "(01)(01)"],
    ["<% const h = xs.some((x) => { %>.<% return x > 1 }) %><%= h %>", "..true"],
    [`<% const e = "😀😀"; /* ( */ const h = raw(atimes(2, ${L})) %><%= e + h %>`, "01😀😀A"],
    ["<% const h = raw(xs.filter((x) => { %>.<% return x > 1 })) %><%= h %>", "...2,3"],
    ["<% const h = xs.map((x) => { return times(1, () => { %>.<% }) }) %><%= h %>", "...T,T,T"],
    ["<% const h = rescue(() => { %><% throwsNow() %><% }) %><%= h %>", "R"],
    [`<% const e = xs.map((x) => x * 2); view.atimes(1, ${L}) %><%= e %>`, "02,4,6"],
    [`<% if (no)\n view.times(1, ${X}) %>`, ""],
    [`<% const h = \`<\${new Foo().atimes(1, ${L})}>\` %><%= h %>`, "0<A>"],
    [`<% if (yes) (yes ? times : done)(1, ${X}) %>`, "x"],
    [`<% for (const q of xs)\n // c\n if (q > 1)\n atimes(1, ${X}) %>`, "xx"],
    [`<% if (yes)\n done()\n else\n view.times(1, ${X}) %>`, ""],
    [`<% do\n view.times(1, ${X})\n while (no) %>`, "x"],
    [`<% const g = function (x) { %>f<% }\n view.times(1, ${X}) %>`, "x"],
    [`<% let q = 1\n /* c */ view.times(1, ${X}) %>`, "x"],
    [`<% const r = /x/\n times(1, ${X}) %>`, "x"],
    ['<% if (id({ class: "x" })) { %><%= later(1) %><% } %>', "1"],
    ['<% const s = "class"\n for (const q of xs) { %><%= later(q) %><% } %>', "123"],
    ["<% switch (1) { case id(1): try { %><%= later(1) %><% } catch {} } %>", "1"],
    [`<% atimes(1, () => { %><%= fail() %><% }).catch(() => done()) %>z`, "z"],
    [`<% const h = atimes(1, ${L}).then((x) => x + 1).finally(done).length %><%= h %>`, "02"],
    [`<% const h = atimes(1, ${X})["then"]((x) => x + 1) %><%= h %>`, "xA1"],
    [`<% const h = none?.atimes(1, ${X}) // c\n .length %><%= h %>`, "undefined"],
    [`<% const g = (a) => \`a\${yes}b\`.concat(${T}); %><%= g(1) %>`, "xatruebT"],
    [`<% if (yes) (function () { return ${T} }).call(1) %>`, "x"],
    [`<% const o = yes && { m()\n { return ${T} } }; %><%= o.m() %>`, "xT"],
    [`<% const o = no ? 1 : { ...{ if() { return ${T} } } }; %><%= o.if() %>`, "xT"],
    [`<% const o = none || <any>{ if() { return ${T} } }; %><%= o.if() %>`, "xT"],
    [`<% const h = view\n .self()\n ["times"](1, ${L}) %><%= h %>`, "0T"],
    [`<% const h = times <number>(1, ${L}) %><%= h %>`, "0T"],
    [`<% if (yes)\n (yes ? times : done)(1, ${L}) %>`, "0"],
    [`<% if (yes)\n [times][0](1, ${L}) %>`, "0"],
    [`<% let q: number\n [times][0](1, ${X}) %>`, "x"],
    [`<% class K extends { a: Foo }["a"] { p = ${T} } %><%= new K().p %>`, "xT"],
    [`<% class K extends class { q = 1 } { p = ${T} } %><%= new K().p %>`, "xT"],
    [`<% const h = ${T}.length\n ${T} %><%= h %>`, "xx1"],
    [`<% const h = ${T} ? 1 : 2\n ${T} %><%= h %>`, "xx1"],
    [`<% const h = ${T}.length\n while (no)\n ${T} %><%= h %>`, "x1"],
    ["<% let z = 0; if (yes) { %>a<% } else\n z = 2 %><%= z %>", "a0"],
    [`<% let z = 0; ${T}; if (no)\n ++z %><%= z %>`, "x0"],
    [`<% let z = 0; ${T}; do\n z++\n while (z < 3) %><%= z %>`, "x3"],
    [`<% let z = 0; ${T}; z = await\n ${T} %><%= z %>`, "xxT"],
    [`<% const h = raw(\`<\${${T}} a\n b, \${${T}} (c>\`) %><%= h %>`, "xx<T a\n b, T (c>"],
    [`<% const h = val(() => { %>k<% return \`\${${T}}\` }) %><%= h %>`, "kxT"],
    [`<% const g = (a) => raw(\`\${${T}} \${${T}}\`); %><%= g(1) %>`, "xxT T"],
    [`<% atimes(1, ${X}).catch(done)\n atimes(1, ${X}) %>`, "xx"],
    [`<% class K\n extends Foo { p = ${T} } %><%= new K().p %>`, "xT"],
    [`<% class K<A> extends\n Foo\n implements\n C { p = ${T} } %><%= new K().p %>`, "xT"],
    ["<% const o = { async class() { %><%= later(1) %><% } }; %><% o.class() %>", "1"],
    [
      "<% class K { async n() { %>x<% done(); return 3 } } const v = await new K().n() %><%= v %>z",
      "x3z",
    ],
    [
      "<% const o = { async n() { %>x<% done(); return 3 } }; const v = await o.n() %><%= v %>z",
      "x3z",
    ],
    [
      "<% const o = { async *n() { %>x<% done(); yield 3 } }; for await (const v of o.n()) { %><%= v %><% } %>z",
      "x3z",
    ],
    [
      "<% const o = { async n() { const a = 3; %>x<% done(); return a } }; const v = await o.n() %><%= v %>z",
      "x3z",
    ],
    [
      "<% const o = { async n() { // c\n %>x<% done(); return 3 } }; const v = await o.n() %><%= v %>z",
      "x3z",
    ],
    [
      "<% async function n() { /* c */ %>x<% done(); return 3 } const v = await n() %><%= v %>z",
      "x3z",
    ],
    ["<% lab: { if (yes) { %><%= later(1) %><% } } %>", "1"],
    ["<% const q = 1\n{ if (yes) { %><%= later(1) %><% } } %>", "1"],
    ["<% switch (1) { case id({ a: 1 }).a: { if (yes) { %><%= later(1) %><% } } } %>", "1"],
    [`<% const g = function* <T>(a: T) { yield ${T} }; %><%= [...g(1)] %>`, "xT"],
    [`<% class K<T extends { a: { b: 1 } }> { p = ${T} } %><%= new K().p %>`, "xT"],
    [`<% class K extends id({ a: { b: Foo } }).a.b { p = ${T} } %><%= new K().p %>`, "xT"],
    [`<% class K<A extends () => { a: 1 }> { p = ${T} } %><%= new K().p %>`, "xT"],
    [`<% const h = [...new Set(${T}), ...new Foo().times(1, ${L})] %><%= h %>`, "x0T,T"],
    [`<% class Q {}\n [times][0](1, ${X}) %>`, "x"],
    [`<% const h = { times }!["times"](1, ${X}) %><%= h %>`, "xT"],
    [`<% const h = function () { return times }()(1, ${X}) %><%= h %>`, "xT"],
    [`<% const h = new class { times = times }().times(1, ${X}) %><%= h %>`, "xT"],
    [`<% const a = 1 < 2; const b = xs.length >\n times(1, ${X}).length %><%= b %>`, "xtrue"],
    [`<% const h = atimes(1, ${X}).then<{\n a: 1;\n b: 2 }>((x) => x + 1) %><%= h %>`, "xA1"],
    [`<% const h = atimes(1, ${X}).then<Array<(a: 1) => () => 1>>((x) => x) %><%= h %>`, "xA"],
    [`<% const h = { t: times }["t"](1, ${L}) + { times }.times(1, ${L}) %><%= h %>`, "00TT"],
    [`<% const h = none?.atimes(1, ${X})!.length %><%= h %>`, "undefined"],
    [`<% const h = view?.atimes(2, ${L}).length %><%= h %>`, "011"],
    [`<% view.atimes?.(2, ${L}) %>`, "01"],
    [`<% view.atimes<Record<string, () => void>>(2, ${L}) %>`, "01"],
    [`<% const h = new Foo().atimes(2, ${L}) %><%= h %>`, "01A"],
    [`<% const f = new Foo(${X}) %><%= f.block !== undefined %>`, "xtrue"],
    [`<% const h = xs.some((x) => x > 2) && !(atimes(1, ${L})) %><%= h %>`, "0false"],
    [`<% const o = { get m() { return ${T} } }; %><%= o.m %>`, "xT"],
    [`<% const o = { ["m"](a, b = raw(2)): string { return ${T} } }; %><%= o.m() %>`, "xT"],
    [`<% class K { m() { %>m<% }\n p = ${T} } %><%= new K().p %>`, "xT"],
    [`<% function g(x: number): { a: string } { return { a: ${T} } } %><%= g(1).a %>`, "xT"],
    [`<% function g(x = ${T}) { return x } %><%= g() %>`, "xT"],
    [`<% const o = { m(x = ${T}) { return x } }; %><%= o.m() %>`, "xT"],
    [`<% const g = (r) => id<Record<string, number>>(${T}); %><%= g(1) %>`, "xT"],
    ["<% class K { static async m() { if (yes) { %><%= later(1) %><% } } } %><% K.m() %>", "1"],
    ["<% const o = { async m<T>(a: T) { %><%= later(a) %><% } }; %><% o.m(1) %>", "1"],
    [`<% const o = { m <T>(a: T) { return ${T} }, if()\n { return 1 } }; %><%= o.m(1) %>`, "xT"],
    [`<% const o = { a: { if()\n { return ${T} } } }; %><%= o.a.if() %>`, "xT"],
    [
      "<% class K { async #p() { %><%= later(1) %><% } m = () => this.#p() } %><% id(new K().m()) %>",
      "1",
    ],
    [`<% const o = { async m(): Promise<any> { return atimes(2, ${L}) } }; %><% o.m() %>`, "01"],
    ["<%= li(() => { /* c */ %>q<% }) %>", "qL"],
    ["<%= li(() => { // c\n %>q<% }) %>", "qL"],
    ["<%== li(() => { /* c */ %>q<% }) %>", "qL"],
    ["<%= xs.some((x) => { %>.<% return x > 9 }) %>", "...false"],
    ["<%== xs.map((x) => { %>.<% return x + 1 }) %>", "...2,3,4"],
    ["<%= raw(xs.filter((x) => { %>.<% return x > 1 })) %>", "...2,3"],
    [`<% const h = function () { return times }()(1, ${L}) %><%= h %>`, "0T"],
    [`<% const h = new class { times = times }().times(1, ${L}) %><%= h %>`, "0T"],
    [`<% let q: number\n [times][0](1, ${L}) %>`, "0"],
    [`<% let q: number\n (yes ? times : done)(1, ${L}) %>`, "0"],
    [`<% let q: string\n \`a\`.concat(times(1, ${L})) %>`, "0"],
    [`<% let q: string\n \`a\`.replace("a", ${X}) %>`, "x"],
    ["<% const o = { k: 1 } %><%= o.k %>", "1"],
    [`<% const o = { h: ${T}, k: 1 } %><%= o.h %>`, "xT"],
    ["<% const g = () => { return 1 } %><%= g() %>", "1"],
    [`<% const K = class { p = ${T} } %><%= new K().p %>`, "xT"],
    ["<% let q: { a: number } %>a", "a"],
    ["<% let o; if (yes) o = { k: 1 } %><% else done() %><%= o.k %>", "1"],
    ["<% if (no) { %>a<% } %><% else { %>b<% } %>", "b"],
    ["<% try { %>a<% throwsNow() } %><% catch { %>b<% } %><% finally { %>c<% } %>", "abc"],
    ["<% let i = 0; do { %>a<% i++ } %><% while (i < 2) %>", "aa"],
    ...["", "!"].flatMap((not): [string, string][] => {
      const Y = "() => { %>y<% }";
      const html = not === "" ? "xy" : "x";
      return [`times(1, ${Y})`, `view.times(1, ${Y})`, `raw(times(1, ${Y}))`, `f({ b: ${Y} })`].map(
        (body) => [`<% if (${not}(${T}.length))\n ${body} %>`, html],
      );
    }),
    [`<% let i = 0; while (${T}.length > i++)\n times(1, ${L}) %>`, "x0x"],
    [`<% while (!${T}.length)\n ${T} %>`, "x"],
    [`<% for (const q of ${T})\n times(1, ${L}) %>`, "x0"],
    [`<% for (const q of ${T}.slice(1))\n ${T} %>`, "x"],
    [`<% const o = { a: ${T}, m()\n { return ${T} } }; %><%= o.m() %>`, "xxT"],
    [`<% const o = { b: { a: ${T}, m()\n { return ${T} } } }; %><%= o.b.m() %>`, "xxT"],
    [
      `<% const o = yes ? { if() { return ${T} } } : { if() { return ${T} } }; %><%= o.if() %>`,
      "xT",
    ],
    [`<% let q: (typeof xs)[0]\n [times][0](1, ${X}) %>`, "x"],
    [`<% const h = xs.length < 2 | id(3) >\n ${T}.length %><%= h %>`, "x1"],
    ["<% if (xs.length < 2 | id(3) >\n 5) { %>b<% } %>c", "c"],
    [`<% const o = { k: function () { return times }()(1, ${L}) }; %><%= o.k %>`, "0T"],
    [`<%= { k: function () { return times }()(1, ${L}) }.k %>`, "0T"],
    [`<% const o = { a: ${T}, k: new Foo().times(1, ${L}) }; %><%= o.k %>`, "x0T"],
    [`<% const h = no ? (1) : function () { return times }()(1, ${L}); %><%= h %>`, "0T"],
    ...["if (H)", "for (const q of H)"].flatMap((header) =>
      ["\n", " "].flatMap((space) =>
        ["[times][0]", "(yes ? times : done)"].map((body): [string, string] => [
          `<% ${header.replace("H", T)}${space}${body}(1, ${L}) %>`,
          "x0",
        ]),
      ),
    ),
    [`<% if (!${T})\n [times][0](1, ${L}) %>`, "x"],
    [`<%= times(":(".length && 1, ${X}) %>`, "xT"],
    [`<%= view.times(1 /* one) */, ${X}) %>`, "xT"],
    [`<%= times(/\\)/.test(")") ? 1 : 0, ${X}) %>`, "xT"],
    [`<%= times(":(".length && 1, () => { %>x<% } %>`, "xT"],
    [`<% const h = id<string | number>(${T}) %><%= h %>`, "xT"],
    [
      `<% class K extends class extends class { r = 1 } { q = 1 } { p = ${T} } %><%= new K().p %>`,
      "xT",
    ],
    ["<%= f({ a: () => { %>x<% } }) %>", "x1"],
    ["<%= af({ a: () => { %><%= later(1) %><% }, b: () => { %>y<% } }) %>", "1yF"],
    ["<%= two(() => { %><%= later(1) %><% }, () => { %><%= later(2) %><% }) %>z", "122z"],
    ["<%= li(() => { %>q<%= two(() => { %>x<% }, () => { %>y<% }) %>r<% }) %>", "qxy2rL"],
    [`<%= times(1, ${L}).length + ${T} %>`, "0x1T"],
    [`<%= 1 + times(1, ${L}) %>`, "01T"],
    [`<%= \`a\${times(1, ${L})} b\` %>`, "0aT b"],
    [`<%= times(1, ${X}); done() %>z`, "xTz"],
    ["<% times(1, () => { %>a<% if (yes)\n /[)}]/.test('a') %>b<% }) %>", "ab"],
    ["<% times(1, () => { %>a<% if (id(yes)) /[)}]/.test('a') %>b<% }) %>", "ab"],
    [`<% if (${T}.length) /[({]/.test('a'); times(1, ${L}) %>z`, "x0z"],
    [`<% if (${T}.length)\n /* ) */ /[)}]/.test('a')\n times(1, ${L}) %>z`, "x0z"],
    [`<% val(() => { %>k<% if (${T}.length) /[)}]/.test('a'); ${T} }) %>z`, "kxxz"],
    [`<% if (${T}.length) /["'\`]/.test('a'); ${T} %>z`, "xxz"],
    [`<% for (const q of ${T}) /[({]/.test('a'); ${T} %>z`, "xxz"],
    [`<% if (yes) { if (${T}.length) /[}]/.test('a') } ${T} %>z`, "xxz"],
    [`<% const h = (${T}.length) / 2 + [id(4) / 2].length %><%= h %>`, "x1.5"],
    [`<% if (yes) { done() }\n /[({]/.test('a'); times(1, ${L}) %>z`, "0z"],
    [
      `<% if (yes) { %>a<% } /[({]/.exec('(')?.forEach(() => { %>m<% }); times(1, ${L}) %>z`,
      "am0z",
    ],
    [`<% try { done() } catch { done() } /[({]/.test('a'); times(1, ${L}) %>z`, "0z"],
    [`<% try { throwsNow() } catch { %>b<% } /["]/.test('a'); times(1, ${L}) %>z`, "b0z"],
    [`<% function g() { done() }\n /[)}]/.test('a'); ${T} %>z`, "xz"],
    [`<% class K { a = ${T} } /["]/.test('a'); ${T} %>z`, "xz"],
    [`<% val(() => { %>k<% if (yes) { done() } /[)}]/.test('a'); ${T} }) %>z`, "kxz"],
    [`<% if /* c */ (yes) /[({]/.test('a'); times(1, ${L}) %>z`, "0z"],
    [`<% if /* c */ (${T}.length) /[({]/.test('a'); times(1, ${L}) %>z`, "x0z"],
    [`<% const h = { k: 1 } / 2 + [id(4) / 2].length; ${T} %><%= h %>`, "xNaN"],
    [`<% const h = { k: ${T} } / 2 + [id(4) / 2].length; ${T} %><%= h %>`, "xxNaN"],
    ["<%= li(() => { %>q<% } %><% if (yes) { %>a<% } /[({]/.test('a') %>z", "qLaz"],
    ["<% const h = id(6) / 2 + [id(4) / 2].length %><%= h %>", "4"],
    ["<% const h = `${{ k: 1 } / 2}` %><%= h %>", "NaN"],
    [`<% const h = \`\${${T}}b\${{ k: 1 } / 2}\` %><%= h %>`, "xTbNaN"],
    [`<%= \`\${${T}}b\${{ k: 1 } / 2}\` %>`, "xTbNaN"],
    [`<%= \`\${${T}}b\${{ k: 1 } / ${T}}\` %>`, "xxTbNaN"],
    [`<% const h = \`\${${T}}b\${{ k: ${T} } / 2}\` %><%= h %>`, "xxTbNaN"],
    [`<%= { k: 1 } / ${T} %>`, "xNaN"],
    [`<%= { a: { k: 1 } / 2, b: ${T} }.b %>`, "xT"],
    [`<% const o = { a: { k: 1 } / 2, b: ${T} } %><%= o.a %><%= o.b %>`, "xNaNT"],
    [`<% const o = { a: { b: { k: ${T} } / 2 } }; ${T} %><%= o.a.b %>`, "xxNaN"],
    [`<% if (yes) { lab: { %>a<% } /["]/.test('a'); times(1, ${L}) } %>z`, "a0z"],
    [`<% if (yes) { lab: { done() } /["]/.test('a'); times(1, ${L}) } %>z`, "0z"],
    [`<% { lab: { %>a<% } /["]/.test('a'); times(1, ${L}) } %>z`, "a0z"],
    [`<% val(() => { lab: { %>a<% } /["]/.test('a'); ${T} }) %>z`, "axz"],
    [`<%= \`\${${T}}\${{ a: { k: 1 } / 2, b: ${T} }.b}\` %>`, "xxTT"],
    [`<% const h = \`\${{ a: { k: 1 } / 2, b: times(1, ${L}) }.b}\` %><%= h %>`, "0T"],
    [`<%= \`\${${T}}\` / 2 + ${T} %>`, "xxNaNT"],
    [`<% const h = \`\${${T}}\` / 2 + ${T} %><%= h %>`, "xxNaNT"],
    [`<%= { b: ${T}, default: { k: 1 } / 2, c: ${T} }.c %>`, "xxT"],
    [`<% const o = { b: 1, default: { k: 1 } / 2, c: ${T} } %><%= o.c %>`, "xT"],
    [`<% if (yes) { done()\n lab: { %>a<% } /["]/.test('a'); times(1, ${L}) } %>z`, "a0z"],
    [`<% if (yes) lab: { %>a<% } /["]/.test('a'); times(1, ${L}) %>z`, "a0z"],
    [`<% if (no) {} else lab: { %>a<% } /["]/.test('a'); times(1, ${L}) %>z`, "a0z"],
    [`<% switch (1) { case id({ a: 1 }).a: { %>a<% } /["]/.test('a'); times(1, ${L}) } %>z`, "a0z"],
    [
      `<% switch (1) { case id({ a: { b: 1 } }).a.b: { %>a<% } /["]/.test('a'); times(1, ${L}) } %>z`,
      "a0z",
    ],
    [
      `<% switch (1) { case val(() => { return 1; }): { %>a<% } /["]/.test('a'); times(1, ${L}) } %>z`,
      "a0z",
    ],
    [
      `<% switch (1) { case 1: { done() } const w = no ? 1 : { k: 1 } / 2; ${T} %><%= w %><% } %>`,
      "xNaN",
    ],
    [`<% const h = yes ? id(1) : { a: 1 } / 2; ${T} %><%= h %>`, "x1"],
    [`<% if (yes) { a: b: { %>a<% } /["]/.test('a'); times(1, ${L}) } %>z`, "a0z"],
    [`<% const h = no ? 1 : yes ?\n xs : { k: 1 } / 2; ${T} %><%= h %>`, "x1,2,3"],
    [`<% switch (1) { default: { %>a<% } /["]/.test('a'); times(1, ${L}) } %>z`, "a0z"],
    [`<% if (yes) { %>a<% done()\n lab: { done() } /["]/.test('a'); times(1, ${L}) } %>z`, "a0z"],
    [`<%= \`a\${times(1, ${L})} b\` + li(${L}) %>`, "0undefinedaT bL"],
    [`<%= yes ? times(1, ${L}) : new class { times = times }().times(1, ${L}) %>`, "0T"],
    [`<%= yes ? times(1, ${L}) : [\`a\${1}\`, ${T}] %>`, "0T"],
    [`<% const h = yes ? times(1, ${L}) : new class { a = 1 }() %><%= h %>`, "0T"],
    [`<%= ((a) => (yes ? ${T} : ${T}))(1) %>`, "xT"],
    ["<% yes && done(yes ? times(1, () => { %>x<% }) : (y) => y) %>", "x"],
    ["<% const h = 1 < 2 && 3 > (times(1, () => { %>x<% }), 2) %><%= h %>", "xtrue"],
  ])("%s", async (src, html) => {
    expect(await run(src, locals)).toBe(html);
  });

  it.each([
    ["return { a: 1 } as Record<string, number>", '{"a":1}'],
    ["return id<Record<string, number>>(4)", "4"],
    ["xs[0]++\n { if (yes) { return 5 } } return 6", "5"],
    ["lab: { if (yes) { return 5 } } return 6", "5"],
    ["return xs.length<4 ? xs.length>\n 2 : 0", "true"],
    ["const o = yes && { m()\n { return 1 } }; o.m()", "undefined"],
    ["return 1 < 2 === 3 >\n 2", "true"],
    ['return"a"', '"a"'],
    ["return`a${1}`", '"a1"'],
    ['return/a/.test("a")', "true"],
    ["if (no) return xs as Array<number>\n return 4", "4"],
    ["const t = function <T>(a: T) { return 1 }; t(1)", "undefined"],
    ['if (id({ class: "a" })) { return 5 } return 6', "5"],
    ["switch (1) { case id(1): try { return 5 } catch {} }", "5"],
    ["return 1 < 2, times(1, () => { %>x<% })", 'x"T"'],
    ["return id<Record<string, number>>({ a: 1 }), times(1, () => { %>x<% });", 'x"T"'],
    ["return 1, times(1, () => { %>x<% }), 3 // c\n", "x3"],
    ["return id<number>(times(1, () => { %>y<% }))", 'y"T"'],
    ["return xs\n .length\n", "3"],
    ["if (no) return 1\n return 2", "2"],
    ['const t = { ["f"]() { return 1 } }; t.f()', "undefined"],
    [`const o = { a: times(1, () => {}), b: ${T}, if() { return 1 } }; o.if()`, "xundefined"],
    ["return xs.length < 2 | id(3) >\n 2", "1"],
    [`return { a: 1, m()\n { return ${T} } }.m()`, 'x"T"'],
  ])("answers a block that ends in %s", async (body, answer) => {
    const src = `<% const h = val(() => { %>x<% ${body} }) %><%= JSON.stringify(h) %>`;
    expect(await run(src, locals)).toBe(`x${answer}`);
  });

  it("raises a block's error through a synchronous helper", async () => {
    for (const src of [
      "<%= raw(await times(1, () => { %><%= fail() %><% })) %>",
      "<%= no || await times(1, () => { %><%= fail() %><% }) %>",
      "<% const h = times(1, () => { %><%= fail() %><% }) %>",
      "<% yes && view.times(1, () => { %><%= fail() %><% }) %>",
      "<% const h = times(1, () => { %><% throwsNow() %><% }) %>",
    ]) {
      await expect(run(src, locals)).rejects.toThrow(/boom|now/);
    }
  });

  it("leaves no rejection unhandled when the helper throws or rescues", async () => {
    const unhandled: unknown[] = [];
    const listen = (error: unknown) => void unhandled.push(error);
    type Listen = (event: "unhandledRejection", listener: typeof listen) => void;
    const { process } = globalThis as unknown as { process: { on: Listen; off: Listen } };
    const throwsAfter = (block: () => unknown) => {
      block();
      throw new Error("helper");
    };
    const rescued = (block: () => unknown) =>
      later(1)
        .then(block)
        .catch(() => "R");
    process.on("unhandledRejection", listen);
    try {
      const scope = { ...locals, throwsAfter, rescued };
      const src = "<% const h = throwsAfter(() => { %><%= fail() %><% }) %>";
      await expect(run(src, scope)).rejects.toThrow("helper");
      const handled =
        "<% const h = rescued(() => { %><%= fail() %><% }) %><%= h %><% const t = times(1, () => { %>x<% }) %>";
      expect(await run(handled, scope)).toBe("Rx");
      const retried =
        "<% try { %><% const h = throwsAfter(() => { %><%= fail() %><% }) %><% } catch { } const t = times(1, () => { %>x<% }) %>";
      expect(await run(retried, scope)).toBe("x");
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", listen);
    }
  });

  it("keeps an Array predicate's block synchronous", () => {
    const some = code("<% const h = xs.some((x) => { %><%= later(x) %><% return x > 1 }) %>");
    expect(some).toContain("xs.some(_tseBlock((x) => {");
    expect(some).toContain("append( later(x) );");
    expect(some).not.toContain("_tseP");
  });

  it("keeps an unfinished statement whole in a synchronous render", () => {
    const { code } = compileJs("<% if (yes) { %>a<% } else\n z = 2 %>", { async: false });
    expect(code).toMatch(/\} else\n z = 2/);
  });

  it.each([
    ["<% const o = { k: 1 } %><%= o.k %>", /\{ k: 1 \}; _ob/],
    [`<% const o = { h: ${T}, k: 1 } %><%= o.h %>`, /k: 1\s+\}; _ob/],
    ["<% const h = `${{ k: 1 } / 2}` %><%= h %>", /`\$\{\{ k: 1 \} \/ 2\}`/],
    [`<% const h = \`\${${T}}b\${{ k: 1 } / 2}\` %><%= h %>`, /\}b\$\{ \{ k: 1 \} \/ 2 \}`/],
    ["<%= f({ a: () => { %>x<% } }) %>", /safeAppend\("x"\);\s+\}\s+\}\)\);/],
    [
      "<% const h = [two(() => { %>c<% }, () => { %>a<% if (yes)\n /[)}]/.test('a') %>b<% })] %>",
      /if \(yes\)\n \/\[\)\}\]\/\.test\('a'\)/,
    ],
    ["<%= two(() => { %>x<% }, () => { %>y<% }) %>", /safeAppend\("y"\);\s+\}\)\)\);/],
    [`<%= times(":(".length && 1, ${X}) %>`, /safeAppend\("x"\);\s+\}\)\s+\)\);/],
    [`<%= view.times(1 /* one) */, ${X}) %>`, /safeAppend\("x"\);\s+\}\)\s+\)\);/],
  ])("parses in a synchronous compile: %s", (src, expected) => {
    const { code } = compileJs(src, { async: false });
    const { diagnostics } = ts.transpileModule(code, { reportDiagnostics: true });
    expect(diagnostics).toEqual([]);
    expect(code).toMatch(expected);
  });

  it.each([
    `<% const h = \`\${${T}}b\${{ a: { k: 1 } / contentFor("s") }.a}\` %>`,
    `<% const h = \`\${${T}}b\${{ k: 1 } / contentFor("s")}\` %>`,
    '<%= { a: { k: 1 } / contentFor("s") }.a %>',
  ])("awaits a flow read after a divided object: %s", (src) => {
    expect(code(src)).toContain('/ (await contentFor("s"))');
  });

  it("appends a raw block tag's value unescaped", async () => {
    expect(await run("<%== li(() => { %>q<% }) %>END", locals)).toBe("qLEND");
    for (const async of [true, false]) {
      const raw = compileJs("<%== li(() => { %>q<% }) %>", { async }).code;
      expect(raw).toContain("_ob.safeExprAppend(");
    }
  });
});

describe("a block inside a synchronous function", () => {
  const later = (value: unknown, ticks = 1) =>
    new Promise((resolve) => setTimeout(resolve, 4 * ticks, value));
  const times = (n: number, block: (i: number) => unknown) => {
    for (let i = 0; i < n; i++) block(i);
    return "T";
  };
  const atimes = async (n: number, block: (i: number) => unknown) => {
    for (let i = 0; i < n; i++) await block(i);
    return "A";
  };
  const locals = {
    later,
    times,
    atimes,
    yes: true,
    no: false,
    none: null,
    xs: [1, 2, 3],
    id: (value: unknown) => value,
    raw: (value: unknown) => value,
    val: (block: () => unknown) => block(),
    done: () => {},
    now: () => {
      throw new Error("now");
    },
    failLater: () => later(0, 12).then(() => Promise.reject(new Error("boom"))),
    lcall: async (block: () => unknown) => {
      await later(0);
      return block();
    },
    tt: (block: (i: number) => unknown) => {
      block(0);
      throw new Error("now");
    },
    fail: () => Promise.reject(new Error("boom")),
    li: async (block: () => unknown) => (await block(), "L"),
    rescue: async (block: () => unknown) => {
      try {
        await block();
      } catch {
        return "R";
      }
      return "";
    },
    Foo: class {
      constructor(block: (i: number) => unknown) {
        block(1);
      }
    },
  };
  const L = "(i) => { %><%= later(i) %><% }";
  const W = "(i) => { %>[<%= later(i) %>]<% }";
  const F = "() => { %><%= fail() %><% }";
  const G = `const g = () => { times(1, ${L}) };`;

  it.each([
    [`<% const g = () => { times(1, ${L}) }; g() %>z`, "0z"],
    [`<% ${G} await g() // c\n %>z`, "0z"],
    [`<% const g = () => { times(1, ${W}) }; g(); g() %>z`, "[0][0]z"],
    [`<% const g = () => { times(1, ${W}) }; const a = g()\n const b = g() %>z`, "[0][0]z"],
    [`<% ${G} done()\n g()\n g() %>z`, "00z"],
    [`<% ${G} if (yes) g() %><% else done() %>z`, "0z"],
    [`<% ${G} if (yes) { g() } %>z`, "0z"],
    [`<% ${G} for (let i = id(0); i < id(2); i++) { g() } %>z`, "00z"],
    [`<% ${G} const p = later(3); g() %><%= p %>z`, "03z"],
    [`<% ${G} const h = none?.g().x; g() %><%= h %>z`, "0undefinedz"],
    [`<% ${G} const o = { m() { return 1 }, n: id(2) }; g() %><%= o.m() + o.n %>z`, "03z"],
    [`<% ${G} let t: { m(): void }; interface I { m(): void } g() %>z`, "0z"],
    [`<% ${G} function q(a = id(2)): { a: number } { return { a } } g() %><%= q().a %>`, "02"],
    [`<% ${G} const h = function () { return times }()(1, ${L}) %><%= h %>`, "0T"],
    [`<% ${G} const h = function () { g(); return 4 }() %><%= h %>`, "04"],
    [`<% ${G} let q: number\n (yes ? times : done)(1, ${L}); g() %>z`, "00z"],
    [`<% ${G} atimes(2, () => { %>(<% g() %>)<% }) %>z`, "(0)(0)z"],
    [`<% ${G} %><%= li(() => { %>(<% g() %>)<% }) %>z`, "(0)Lz"],
    [`<% ${G} xs.forEach((x) => { %>(<% g() %>)<% }) %>z`, "(0)(0)(0)z"],
    [`<% const g = (x) => { times(1, () => { %><%= later(x) %><% }) }; xs.forEach(g) %>z`, "123z"],
    [`<% const g = () => { atimes(2, ${W}) }; g() %>z`, "[0][1]z"],
    [`<% const g = () => { return atimes(2, ${L}) }; g() %>z`, "01z"],
    [`<% const g = () => { done()\n times(1, ${L})\n times(1, ${L}) }; g() %>z`, "00z"],
    [`<% const g = () => { times(1, () => { times(1, ${L}) }) }; g() %>z`, "0z"],
    [`<% const g = () => { const f = () => { times(1, ${L}) }; f(); f() }; g() %>z`, "00z"],
    [`<% const g = () => { %><%= times(1, ${L}).length %><% }; g() %>z`, "10z"],
    [`<% const g = () => { times(1, function (i) { %><%= later(i) %><% }) }; g() %>z`, "0z"],
    [`<% const g = function () { return new Foo(${L}) }; const f = g() %>z`, "1z"],
    [`<% const g = async () => { times(1, ${L}) }; g() %>z`, "0z"],
    [`<% const h = xs.map((x) => { times(1, ${L}); return x }) %>|<%= h %>`, "000|1,2,3"],
    [`<% const o = { get m() { times(1, ${L}); return 1 } }; %><%= o.m %>z`, "01z"],
    [`<% class K { p = times(1, ${L}) } const k = new K() %>|<%= k.p %>`, "0|T"],
    [`<% const o = { get m() { times(1, ${L}); return 1 } }; const h = o.m %>z`, "0z"],
    ["<% const g = async () => { times(await later(1), L) }; await g() %>z", "0z"],
    [
      "<% const g = function* () { times(yield 1, L) }; const i = g(); i.next(); i.next(1) %>z",
      "0z",
    ],
    [
      "<% const g = async () => { await atimes(await later(2), W); %>q<% }; await g() %>z",
      "[0][1]qz",
    ],
    ["<% G li(() => { %><% g(await later(1)) %>b<% }) %>z", "0bz"],
    [
      "<% times(3, (i) => { const h = times(await later(1, 4 - i), (j) => { %>[<%= later(i, 3 * i) %>]<% }) %>b<%= i %><% }) %>z",
      "[[[0]b01]b12]b2z",
    ],
    ["<% G xs.forEach((x) => { %>(<% g() %><%= later(x, 4 - x) %>)<% }) %>z", "(01)(02)(03)z"],
    [
      "<% const g = () => { try { val(() => { %>a<%= id(1) %><% now() }) } catch { } times(1, L) }; g() %>z",
      "a10z",
    ],
    [
      "<% const o = { get m() { times(1, L); return 1 } }; try { now() } catch { %>c<% } const h = o.m %>z",
      "c0z",
    ],
    ["<% const g = async () => { await later(1); times(1, L) }; await g() %>z", "0z"],
    [
      "<% async function g(x: number): Promise<number> { times(1, W); return x } %><%= g(4) %>z",
      "[0]4z",
    ],
    ["<% G function v(a: number): void; function v(a: any) { return id(a) } g(); v(1) %>z", "0z"],
    ["<% H %><%= await g(3) %>z", "[3]Lz"],
    ["<% H if (await g(3)) { %>y<% } %>z", "[3]yz"],
    ["<% H const q = await Promise.all([g(1), g(2)]) %><%= q %>z", "[[1]2]L,Lz"],
    ["<% H const o = { a: g(1), b: await g(2) } %><%= o.b %>z", "[[1]2]Lz"],
    ["<% J const h = [g(), await later(1, 8)] %>z", "0bz"],
    [
      "<% J const h = `${g()}${await later(1)}`, k = g() ? 1 : await id<number>(3) %><%= k %>z",
      "0b0b3z",
    ],
    ["<% const g = () => { tt(L) }; try { g() } catch { %>c<% } %>z", "0cz"],
    ["<% const g = () => { try { tt(L) } catch { } }; g() %>z", "0z"],
    [
      "<% async function* g() { %>a<% yield 1; %>b<% yield 2 } for await (const x of g()) { %>(<%= x %>)<% } %>z",
      "a(1)b(2)z",
    ],
    [
      "<% const o = { async *g() { times(1, L); yield 1 } }; for await (const x of o.g()) { %>(<%= x %>)<% } %>z",
      "0(1)z",
    ],
    [
      "<% FL times(2, (i) => { if (i) { try { const h = await g() } catch { %>c<% } } else { %><%= later(1) %>b<%= later(2, 40) %>d<% } }) %>z",
      "1bc2dz",
    ],
    [
      "<% FL times(2, (i) => { if (i) { try { if (await g()) { %>n<% } } catch { %>c<% } } else { %><%= later(1) %>b<%= later(2, 40) %>d<% } }) %>z",
      "1bc2dz",
    ],
    ["<% G const h = [id(1), await li(() => { %>i<% })] %>z", "iz"],
    ["<% G xs.x = await (async () => { %>i<% return 1 })() %>z", "iz"],
    ["<% G if (id(1) && await (async () => { %>i<% return 1 })()) { } %>z", "iz"],
    ["<% G const h = [id(1), await new Promise((r) => { %>i<% r(3) })] %>z", "iz"],
    [
      "<% G const h = [id(1), await function () { return 4 }(), await new class { a = 5 }().a] %><%= h %>z",
      "1,4,5z",
    ],
    ["<% FS try { await lcall(g) } catch { %>c<% } %>z", "cz"],
    ["<% FS try { return await lcall(g) } catch { %>c<% } %>z", "cz"],
    [
      "<% const g = async () => { const h = times(1, (i) => { %><%= i %><% }); times(1, (i) => { %>x<% }); %>a<% }; const p = g() %>b",
      "0xab",
    ],
    [
      "<% async function* g() { yield 1; times(1, L) } for await (const x of g()) { %>(<%= x %>)<% } %>z",
      "(1)0z",
    ],
    [
      "<% const o = { async *g() { if (yes) { yield 1; times(1, L) } } }; for await (const x of o.g()) { %>(<%= x %>)<% } %>z",
      "(1)0z",
    ],
    ["<% FS try { if (g()) { done() } } catch { %>c<% } %>z", "cz"],
    ["<% FS try { if (await lcall(g)) { done() } } catch { %>c<% } %>z", "cz"],
    ["<% FS for (const x of [1, 2]) { try { switch (g()) { } } catch { %>c<% } } %>z", "ccz"],
    ["<% FS try { %>a<% if (g()) { %>b<% } %><% } catch { %>c<% } %>z", "acz"],
    ["<% G function as(v: unknown): asserts v { g() } as(1); %>z", "0z"],
    ["<% G const h = [id(1), await id`a${id(2)}`.length] %><%= h %>z", "1,2z"],
    [
      "<% FS const h = async () => { try { const v = await g() } catch { %>c<% } }; await h() %>z",
      "cz",
    ],
    [
      "<% FL const h = async () => { try { const v = [g(), await later(1, 5)] } catch { %>c<% } }; const p = h(); await p %>z",
      "cz",
    ],
    [
      "<% FS const h = async () => { try { const v = await g() } catch { %>c<% } }; const p = h() %>a<%= later(1) %>b<%= later(2, 60) %><% await p %>z",
      "a1bc2z",
    ],
    [
      "<% FS const o = { async m(n) { try { if (g()) { } } catch { %>c<% } return [this === o, arguments.length] } }; %><%= await o.m(1) %><% %>z",
      "ctrue,1z",
    ],
    ["<% G const o = { async m() { %>x<% g(); return 3 } } %><%= o.m() %><% %>z", "x03z"],
    ["<% G const o = { async m() { %>x<% g(); return 3 } }; await o.m() %>z", "x0z"],
    [
      "<% G const o = { async m() { %>x<% g(); return 3 } } %><%= await Promise.all([o.m()]) %><% %>z",
      "x03z",
    ],
    ["<% G class K { async m() { %>x<% g(); return 3 } } %><%= new K().m() %><% %>z", "x03z"],
    [
      "<% FL const o = { async m() { try { const v = await g() } catch { %>c<% } } }; const p = o.m() %>a<%= later(1) %>b<%= later(2, 60) %><% await p %>z",
      "a1bc2z",
    ],
    [
      "<% G await Promise.all([1, 2].map(async (x) => { %>(<% g() %><%= x %>)<% })) %>z",
      "((01)02)z",
    ],
    [
      "<% G const h = await Promise.all([1].map(async (x) => { %>(<% g(); return x %><% })) %>z",
      "(0z",
    ],
    [
      "<% G const k = async () => { await Promise.all(Array.from([1], async (x) => { %>(<% g() %>)<% })) }; await k() %>z",
      "(0)z",
    ],
    [
      "<% G %><%= await Promise.all([1].map(async (x) => { %>(<% g() %>)<% return x })) %><% %>z",
      "(0)1z",
    ],
    [
      "<% FL await Promise.all([1, 2].map(async (x) => { try { const v = await g() } catch { %>c<% } %>k<% })) %>z",
      "ckckz",
    ],
    ["<% G const o = { a: times(1, L), async m() { %>x<% } }; await o.m() %>z", "0xz"],
    [
      "<% const o = { a: times(1, (i) => { %>q<% }), async m() { %>x<% }, b: () => { times(1, L) } }; await o.m(); o.b() %>z",
      "qx0z",
    ],
    ["<% G declare function dd(a: number): void; g() %>z", "0z"],
    [
      "<% G const q = xs as (number | string)[], r = xs satisfies (number)[]; g() %><%= q.length %>",
      "03",
    ],
    ["<% G try { g(); now() } catch (e) { %>c<% } finally { g() } %>z", "0c0z"],
    ["<% G switch (id(2)) { case yes ? 2 : 1: g(); break; case 3: { g() } } %>z", "0z"],
    ["<% G if (no) { return g() } if (yes) return g() %>z", "0"],
    [
      "<% G lab: for (const x of xs) { if (x == 2) continue lab; g() } let i = 0; do g(); while (++i < 2) %>z",
      "0000z",
    ],
    ["<% G if (g(), yes) return; %>z", "0"],
    ["<% G if (no) return; else g() %>z", "0z"],
    ["<% G if (no) var q = 1; else g(); do var r = 1; while (no) %><%= r %>z", "01z"],
    ["<% G await using a = null; %>z", "z"],
    ["<% FS for (const x of [1, 2]) { try { if (g()) { } break; } catch { %>c<% } } %>z", "ccz"],
    ["<% G switch (g()) { default: return } %>z", "0"],
    ["<% G if (times(1, L)) { g(); return 3 } %>z", "00"],
    ["<% G for (const x of xs.map((q) => { %>q<% return q })) { g(); return } %>z", "qqq0"],
    [
      "<% FS const h = async () => { if (times(1, L)) { g(); return 3 } }; try { await h() } catch { %>c<% } %>z",
      "0cz",
    ],
    ["<% G async function h(n) { %>[<%= n %>]<% var n = 7; %><%= n %><% } await h(2) %>", "[2]7"],
    [
      "<% G async function h(n) { %>[<%= arguments.length %><%= n %>]<%= arguments[0] %><% } await h(2, 3) %>",
      "[22]2",
    ],
    [
      "<% FS const h = async () => { try { await later(1); g(); await later(1, 15) } catch { done() } }; const p = h() %>a<%= later(1, 5) %>b<%= later(2, 30) %><% await p %>z",
      "a1b2z",
    ],
    [
      "<% FS const h = async () => { %>i<% try { await later(1); g(); await later(1, 15) } catch { done() } }; const p = h() %>a<%= later(1, 5) %>b<%= later(2, 30) %><% await p %>z",
      "ia1b2z",
    ],
    [
      "<% FS async function* h() { try { await later(1); g(); await later(1, 15); yield 1 } catch { done() } } const p = h().next() %>a<%= later(1, 5) %>b<%= later(2, 30) %><% await p %>z",
      "a1b2z",
    ],
    [
      "<% FS async function* h() { %>i<% try { await later(1); g(); await later(1, 15); yield 1 } catch { done() } } const p = h().next() %>a<%= later(1, 5) %>b<%= later(2, 30) %><% await p %>z",
      "ia1b2z",
    ],
    [
      "<% FS const h = async () => { try { await fail() } catch { try { g() } catch { return 'c' } } }; const p = h() %>a<%= later(1, 5) %>b<%= later(2, 30) %><%= await p %>z",
      "a1b2cz",
    ],
    [
      "<% FS const h = async () => { await later(1); return 5 }; const p = h(); try { g() } catch { %>c<% } %><%= await p %>z",
      "c5z",
    ],
    [
      "<% FS const h = async () => { %>i<% await later(1); return 5 }; const p = h(); try { g() } catch { %>c<% } %><%= await p %>z",
      "ic5z",
    ],
    [
      "<% FS async function* h() { yield 1; yield 2 } const i = h(); await i.next(); const p = i.next(); try { g() } catch { %>c<% } %><%= (await p).value %>z",
      "c2z",
    ],
    [
      "<% G async function* h(xs) { for await (const x of xs) yield x * 2; return 9 } for await (const x of h([1, 2])) { %>(<%= x %>)<% } %>z",
      "(2)(4)z",
    ],
    [
      "<% G async function* h(xs) { const q = yield* xs; for await (const x of xs) { const r = yield [x, q]; if (r) return r, 8 } } const i = h([1]); const r = [await i.next(), await i.next(), await i.next(5)] %><%= JSON.stringify(r) %>z",
      '[{"value":1,"done":false},{"value":[1,null],"done":false},{"value":8,"done":true}]z',
    ],
    [
      "<% G const h = async (x) => { await using a = { [Symbol.asyncDispose]: async () => { done() } }; await (await id(id))<number>(x); g(); return -(await later(x)) + await later(1) }; const v = await h(3) %><%= v %>z",
      "0-2z",
    ],
    ["<% G1 if (no) return\n; else g() %>z", "0z"],
    ["<% G1 if (no) var q = 1\n; else g() %>z", "0z"],
    ["<% G1 if (no) return g()\n; else g() %>z", "0z"],
    ["<% G1 for (const x of [1]) { if (no) break\n; else g() } %>z", "0z"],
    ["<% G1 do var q = 1\n; while (no) %>z", "z"],
    ["<% G1 const h = () => 1\n;[1].forEach(g) %>z", "0z"],
    ["<% G1 if (yes) return\n;[1].forEach(g) %>z", ""],
    ["<% G const o = { a: g(), async m() { %>x<% return 3 } }; await o.m() %>z", "0xz"],
    ["<% G let o; o = { a: g(), async m() { %>x<% return 3 } }\n await o.m() %>z", "0xz"],
    ["<% G if (yes) var o = { a: g(), async m() { %>x<% } }; else done(); await o.m() %>z", "0xz"],
    [
      "<% G const o = [g(), { b: [async () => { %>x<% }] }], k = 3; await o[1].b[0]() %><%= k %>z",
      "0x3z",
    ],
    [
      "<% FS try { const o = { a: g(), m() { %>x<% } }; now() } catch (e) { %><%= e.message %><% } %>z",
      "boomz",
    ],
    [
      "<% FS const h = async () => { try { return { a: g(), m() { %>x<% } } } catch { %>c<% } }; await h() %>z",
      "cz",
    ],
    [
      "<% FS const h = async () => { try { if (yes) return [g(), () => { %>x<% }, () => { %>y<% }]; else done() } catch { %>c<% } }; await h() %>z",
      "cz",
    ],
    [
      "<% G const h = async () => { return { a: g(), async m() { %>x<% return { b: g(), n() { %>y<% } } } } }; const o = await h(); const q = await o.m(); q.n() %>z",
      "0x0yz",
    ],
    ["<% G const f = () => { return { a: 1, m() { %>x<% } } }; f().m(); g() %>z", "x0z"],
    [
      "<% G const h = val(() => { %><%= id(1) %><% return { a: g(), m() { %>x<% return 4 } } }) %>|<% const o = await h; %><%= o.m() %>z",
      "10|x4z",
    ],
    ["<% FS try { return { a: g(), m() { %>x<% } } } catch { %>c<% } %>z", "cz"],
    [
      "<% G const h = async () => { for await (const f of [() => { %>i<% return 4 }]) { f() } }; await h(); g() %>z",
      "i0z",
    ],
    ["<% G if (no) return { m() { %><% } } ; else g() %>z", "0z"],
    ["<% G if (no) return { m() { %><% } } /* c */\n; else g() %>z", "0z"],
    [
      "<% G const h = async (x, a) => { const y = [await x++, await a.n--, await <any>later(1), await 5..toFixed(1), await 1.5.toFixed(0), await <Promise<number>>later(2)]; return [...y, x, a.n] }; const v = await h(1, { n: 2 }) %><%= v %>z",
      "1,2,1,5.0,2,2,2,1z",
    ],
    [
      "<% G async function* h() { const s = `<${yield 'a'}|${yield `b${1}`}>`; yield s } const i = h(); const r = [await i.next(), await i.next(3), await i.next(4)].map((x) => x.value) %><%= r %>z",
      "a,b1,<3|4>z",
    ],
    [
      "<% FS async function* q() { { await using a = { [Symbol.asyncDispose]: () => later(1) }; yield 1 } yield 2 } const i = q(); await i.next(); const p = i.next(); try { g() } catch { %>c<% } const r = await p %><%= r.value %>z",
      "c2z",
    ],
    [
      "<% FS const h = async () => { try { return li(() => { g(); %>x<% }) } catch { %>c<% } }; await h() %>z",
      "cz",
    ],
    [
      "<% G async function* h() { yield\n yield 2 } for await (const x of h()) { %>(<%= x %>)<% } %>z",
      "(undefined)(2)z",
    ],
    [
      "<% G async function* h() { yield\n const a = yield 2\n yield a } const i = h(); const r = [await i.next(), await i.next(), await i.next(3)].map((x) => x.value) %><%= r %>z",
      ",2,3z",
    ],
    [
      "<% G async function* h() { const a = [yield\n, yield 2]; yield\n (yield a) } const i = h(); const r = [await i.next(), await i.next(3), await i.next(4), await i.next(), await i.next()].map((x) => x.value) %><%= JSON.stringify(r) %>z",
      "[null,2,null,[3,4],null]z",
    ],
    ["<% G const h = async () => { if (yes) return\n (done)() }; g(); await h() %>z", "0z"],
    [
      "<% G class K { async m(): Promise<{ k: number }> { return { k: 1 } } } %><%= (await new K().m()).k %>z",
      "1z",
    ],
    [
      "<% G async function h(): Promise<{ k: number }> { return { k: 1 } } %><%= (await h()).k %>z",
      "1z",
    ],
    [
      "<% G async function* h(): AsyncGenerator<{ k: number }, void, number> { yield { k: 1 } } for await (const x of h()) { %><%= x.k %><% } %>z",
      "1z",
    ],
    [
      "<% G async function h(): Promise<{ k: number }> { %>x<% g(); return { k: 1 } } %><%= (await h()).k %>z",
      "x01z",
    ],
    [
      "<% G class K { async m(): Promise<() => { k: number }> { g(); return () => ({ k: 1 }) } } %><%= (await new K().m())().k %>z",
      "01z",
    ],
    ["<% G for (let o = { m() { %>x<% } }, i = 0; i < 2; i++) o.m()\n g() %>z", "xx0z"],
    ["<% G for (let o = [() => { %>x<% }], i = 0; i < 2; i++) o[0]()\n g() %>z", "xx0z"],
    ["<% G for (let f = () => { %>x<% }, i = 0; i < 2; i++) f()\n g() %>z", "xx0z"],
    ["<% G for (var o = { m() { %>x<% } }, i = 0; i < 2; i++) o.m()\n g() %>z", "xx0z"],
    ["<% G let o, i; for (o = { m() { %>x<% } }, i = 0; i < 2; i++) o.m()\n g() %>z", "xx0z"],
    [
      "<% G async function* h() { return yield } const i = h(); const r = [await i.next(), await i.next(3)].map((x) => x.value) %><%= r %>z",
      ",3z",
    ],
    [
      "<% G async function* h() { return yield; } const i = h(); const r = [await i.next(), await i.next(3)].map((x) => x.value) %><%= r %>z",
      ",3z",
    ],
    [
      "<% G async function* h() { return yield 1, yield } const i = h(); const r = [await i.next(), await i.next(3), await i.next(4)].map((x) => x.value) %><%= r %>z",
      "1,,4z",
    ],
    [
      "<% G async function* h() { const a = await (yield); yield yield; return [a, yield, `${yield}`] } const i = h(); const r = []; for (let n = 0; n < 6; n++) r.push((await i.next(n)).value) %><%= JSON.stringify(r) %>z",
      '[null,null,2,null,null,[1,4,"5"]]z',
    ],
    ["<% G const { a = { m() { %>i<% return 4 } } } = {} as any; a.m(); g() %>z", "i0z"],
    [
      "<% G const { a = { m() { %>i<% return 4 } }, b } = { b: 2 } as any; g() %><%= a.m() + b %>z",
      "0i6z",
    ],
    [
      "<% G let [a = { m() { %>i<% return 4 } }, b] = [undefined, 2] as any; g() %><%= a.m() + b %>z",
      "0i6z",
    ],
    ["<% const { a = { m() { %>i<% return 4 } }, b } = { b: 2 } as any %><%= a.m() + b %>z", "i6z"],
    [
      "<% FS async function* h() { yield 1; yield 2 } const i = h(); await (async () => { await i.next() })(); const p = i.throw(new Error('q')).catch(() => 5); try { g() } catch { %>c<% } await p %>z",
      "cz",
    ],
    [
      "<% FS async function* h() { %>x<% yield 1; yield 2 } const i = h(); await (async () => { await i.next() })(); const p = i.throw(new Error('q')).catch(() => 5); try { g() } catch { %>c<% } await p %>z",
      "xcz",
    ],
    [
      "<% FS async function* h() { yield 1; yield 2 } const i = h(); await (async () => { await i.next() })(); const p = i.return(5); try { g() } catch { %>c<% } await p %>z",
      "cz",
    ],
    [
      "<% G const id = (x) => x; async function* h() { const a = yield yield; const b = [yield yield, 2]; return [a, b, id(yield yield)] } const i = h(); const r = []; for (let n = 0; n < 7; n++) r.push((await i.next(n)).value) %><%= JSON.stringify(r) %>z",
      "[null,1,null,3,null,5,[2,[4,2],6]]z",
    ],
    [
      "<% G const h = async () => { async function q(): Promise<(x: number) => { b: 2 }> { return () => ({ b: 2 }) } return (await q())({ a: 1 }) } %><%= JSON.stringify(await h()) %>z",
      '{"b":2}z',
    ],
    [
      "<% G async function q(): Promise<(x: number) => { b: 2 }> { return () => ({ b: 2 }) } const v = (await q())(1); g() %><%= JSON.stringify(v) %>z",
      '0{"b":2}z',
    ],
    [
      "<% G function q(): (x: number) => { b: 2 } { return () => ({ b: 2 }) } const v = q()(1); g() %><%= JSON.stringify(v) %>z",
      '0{"b":2}z',
    ],
    [
      "<% G async function q(): Promise<(x: number) => { b: 2 }> { %>x<% return () => ({ b: 2 }) } const v = (await q())(1); g() %><%= JSON.stringify(v) %>z",
      'x0{"b":2}z',
    ],
    [
      "<% G const h = async () => { const v = await (async function (): Promise<(x: number) => { b: 2 }> { return () => ({ b: 2 }) })(); return v(1) } %><%= JSON.stringify(await h()) %>z",
      '{"b":2}z',
    ],
    [
      "<% G const h = async () => { const v = await function (): () => { b: 2 } { return () => ({ b: 2 }) }; g(); return v()() } %><%= JSON.stringify(await h()) %>z",
      '0{"b":2}z',
    ],
    [
      "<% G class K extends (Object as new () => { b: 2 }) { m(): Array<() => { b: 2 }> { return [] } } const v = new K().m(); g() %><%= v.length %>z",
      "00z",
    ],
    [
      "<% G const h = async () => { function q(): () => { b: 2 } { return () => ({ b: 2 }) } return q()() } %><%= (await h()).b %>z",
      "2z",
    ],
    ["<% function q(): () => { b: 2 } { return () => ({ b: 2 }) } %><%= q()().b %>z", "2z"],
    ["<% G class K { a = [g(), () => { %>x<% }] } const k = new K(); k.a[1]() %>z", "0xz"],
    [
      "<% G async function a(): Promise<string> { done() }\nclass K { async m() { g(); return 3 } } %><%= await new K().m() %>z",
      "03z",
    ],
    [
      "<% G class K { async m() { g(); return 3 } }\nasync function a(): Promise<string> { g(); done() } %><%= await new K().m() %><% await a() %>z",
      "030z",
    ],
    [
      "<% G const a = async (): Promise<string> => { done() }\nclass K { async m() { g(); return 3 } } %><%= await new K().m() %>z",
      "03z",
    ],
    [
      "<% G async function a(): { a: number } { g(); return { a: 1 } }\nclass K { async m() { g(); return 3 } } %><%= await new K().m() %><%= (await a()).a %>z",
      "0301z",
    ],
    [
      "<% G async function a(): Promise<string> | { a: number } { g(); return { a: 1 } } %><%= (await a()).a %>z",
      "01z",
    ],
    [
      "<% async function* f(n) { %><%= (yield 1) + n %><% } const i = f(2); const r = [(await i.next()).value, (await i.next(3)).done] %>|<%= r %>",
      "5|1,true",
    ],
    [
      "<% async function* f() { %><%= yield 1 %>,<%= yield %>,<%= yield(2) %><% } const i = f(); const r = []; for (let n = 0; n < 4; n++) r.push((await i.next(n)).value) %>|<%= JSON.stringify(r) %>",
      "1,2,3|[1,null,2,null]",
    ],
    [
      "<% const o = { *f(n) { %><%= (yield 1) + n %><% } }; const i = o.f(2); const r = [i.next().value, i.next(3).done] %>|<%= r %>",
      "5|1,true",
    ],
    [
      "<% G async function* f(n) { g(); %><%= (yield 1) + n %><%= yield 2 %><% } const i = f(2); const r = [await i.next(), await i.next(3), await i.next(4)].map((x) => x.value) %>|<%= JSON.stringify(r) %>",
      "054|[1,2,null]",
    ],
  ])("%s", async (src, html) => {
    const code = src
      .replace(
        /\bG1(?= )/,
        "const g = () => { times(1, (i) => { %><%= later(i) %><% }); return 1 };",
      )
      .replace(/\bH(?= )/, "const g = (x) => li(() => { %>[<%= later(x) %>]<% });")
      .replace(/\bJ(?= )/, "const g = () => { times(1, (i) => { %><%= later(i) %>b<% }) };")
      .replace(/\bFS(?= )/, "const g = () => { times(1, () => { %><%= failLater() %><% }) };")
      .replace(/\bFL(?= )/, "const g = () => atimes(1, () => { %><%= failLater() %><% });")
      .replace(/\bG(?= )/, G)
      .replace(/([( ])L\)/g, (_, before) => `${before}${L})`)
      .replace(/, W\)/g, `, ${W})`);
    expect(await run(code, locals)).toBe(html);
  });

  it.each([
    [`() => { times(1, ${L}); return 5 }`, "0|5"],
    [`() => { return times(1, ${L}) }`, '0|"T"'],
    [`() => times(1, ${L})`, '0|"T"'],
    [`() => { const o = { a: times(1, ${L}), b: 2 }; return o }`, '0|{"a":"T","b":2}'],
    [`(a = times(1, ${L})) => a`, '0|"T"'],
    [`() => { const h = val(() => { %>x<%= id(1) %><% return 7 }); return h }`, "x1|7"],
  ])("returns the value of %s", async (fn, html) => {
    const src = `<% const g = ${fn}; const h = g() %>|<%= JSON.stringify(h) %>`;
    expect(await run(src, locals)).toBe(html);
  });

  it("tells suspended blocks apart on a platform with only AsyncContext", async () => {
    const create = () => {
      const store = getAsyncContext().create<unknown>();
      const run = (scope: unknown, block: () => unknown) => store.run(scope, block);
      return { getStore: () => store.getStore(), run };
    };
    const scope = { ...locals, [CONTEXT]: () => ({ create }) };
    const slow = "const g = () => atimes(1, () => { %><%= failLater() %><% });";
    for (const [src, html] of [
      [
        `<% ${slow} times(2, (i) => { if (i) { try { const h = await g() } catch { %>c<% } } else { %><%= later(1) %>b<%= later(2, 40) %>d<% } }) %>z`,
        "1bc2dz",
      ],
      [
        `<% ${G} const h = async () => { %>x<% g(); await later(1); return 3 } %><%= h() %>z`,
        "x03z",
      ],
    ]) {
      expect(await run(src, scope)).toBe(html);
    }
  });

  it("raises the block's error from the render, and leaves none unhandled", async () => {
    const unhandled: unknown[] = [];
    const listen = (error: unknown) => void unhandled.push(error);
    type Listen = (event: "unhandledRejection", listener: typeof listen) => void;
    const { process } = globalThis as unknown as { process: { on: Listen; off: Listen } };
    process.on("unhandledRejection", listen);
    try {
      for (const src of [
        `<% const g = () => { times(1, ${F}) }; g() %>z`,
        `<% const g = () => { atimes(1, ${F}) }; g() %>z`,
        `<% const g = () => { times(1, ${F}); return 1 }; const h = g() %>z`,
        `<% const o = { get m() { times(1, ${F}); return 1 } }; const h = o.m %>z`,
        ...[
          "if (g(), yes) return",
          "switch (g()) { default: return }",
          `if (times(1, ${L})) { g(); return 3 }`,
          "if (yes) { const o = { a: g(), m() { %>x<% } }; return }",
          "const o = { a: g(), m() { %>x<% } }; try { done() } catch { %>c<% }",
          "const o = [g(), () => { %>x<% }]; try { done() } catch { %>c<% }",
        ].map((code) => `<% const g = () => { times(1, ${F}) }; ${code} %>z`),
        `<% const g = () => { try { val(() => { %>a<%= id(1) %><% now() }) } catch { } times(1, ${F}) }; g() %>z`,
      ]) {
        await expect(run(src, locals)).rejects.toThrow("boom");
      }
      for (const [src, html] of [
        [`<% const g = () => { rescue(${F}) }; g() %>z`, "z"],
        [`<% const g = () => atimes(1, ${F}); g().catch(done) %>z`, "z"],
        [`<% const h = rescue(() => { const q = times(await later(1), ${F}) }) %><%= h %>z`, "Rz"],
        [
          `<% const g = () => { times(1, ${F}) }; rescue(() => { g(await later(1)); %>n<% }) %>z`,
          "z",
        ],
        [`<% const g = async () => { times(1, ${F}) }; g().catch(done) %>z`, "z"],
        [
          `<% const g = async () => { await later(1); times(1, ${F}) }; try { await g() } catch { %>c<% } %>z`,
          "cz",
        ],
        [`<% const g = () => { try { tt(${F}) } catch { } }; g() %>z`, "z"],
        [`<% const g = () => atimes(1, ${F}); await Promise.allSettled([g()]) %>z`, "z"],
        [`<% const g = () => { times(1, ${F}) }; try { g() } catch { %>c<% } %>z`, "cz"],
        [`<% const g = () => { times(1, ${F}); now() }; try { g() } catch { %>c<% } %>z`, "cz"],
      ]) {
        expect(await run(src, locals)).toBe(html);
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", listen);
    }
  });
});

describe("a layout yield in an output tag", () => {
  const output = (src: string) => /_ob\.append\(await \((.*)\)\);/.exec(code(src))![1].trim();

  it("reads an operator after a bare yield as an operator on its result", () => {
    for (const rest of [
      "+ nope",
      "- nope",
      "* nope",
      "/ nope",
      "|| nope",
      "&& nope",
      "?? nope",
      "? a : b",
      "?.length",
      ".length",
      "=== nope",
      "!== nope",
      "< nope",
      "in nope",
      "in `a`",
      "as string",
      "<nope",
      "<nope && a > b",
      "<= nope",
      "< a > nope",
      "instanceof Nope",
      "/* c */ + nope",
    ]) {
      expect(output(`<%= yield ${rest} %>`)).toBe(`(await yield) ${rest}`);
    }
    expect(output("<%= yield + nope; %>")).toBe("(await yield) + nope");
    expect(code("<%= yield\n + nope %>")).toContain("(await yield)\n + nope");
  });

  it("reads a section name after a yield", () => {
    expect(output("<%= yield %>")).toBe("(await yield)");
    expect(output("<%= yield; %>")).toBe("(await yield)");
    expect(code("<%= yield(\n  nope) %>")).toContain("(await _(\n  nope))");
    for (const [tag, section] of [
      ['yield "sidebar"', '"sidebar"'],
      ['yield("sidebar")', '"sidebar"'],
      ['yield ("sidebar")', '"sidebar"'],
      ["yield name", "name"],
      ["yield inner", "inner"],
      ["yield as", "as"],
      ["yield -1", "-1"],
      ["yield <T>nope", "<T>nope"],
      ["yield <string><unknown>nope", "<string><unknown>nope"],
      ["yield <Array<string>><unknown>nope", "<Array<string>><unknown>nope"],
      ["yield <Array<string>>nope", "<Array<string>>nope"],
      ["yield <{a: 1}>nope", "<{a: 1}>nope"],
      ["yield <() => void>nope", "<() => void>nope"],
      ["yield <Map<string, { a: 1 }[]>>(nope)", "<Map<string, { a: 1 }[]>>(nope)"],
      ['yield <"a" | "b">"a"', '<"a" | "b">"a"'],
      ["yield !name", "!name"],
      ["yield name || other", "name || other"],
      ['yield ("a") + f(1)', '("a") + f(1)'],
    ]) {
      expect(output(`<%= ${tag} %>`)).toBe(`(await _(${section}))`);
    }
    expect(output('<%= yield("a") + yield("b") %>')).toBe('(await _("a")) + (await _("b"))');
  });

  it("reads the layout's content outside an author's generator", () => {
    const own = "<% async function* f() { %><%= yield 1 %><% } %>";
    expect(code(`${own}<%= yield %>`)).toContain("_ob.append(await ( (await yield) ));");
    expect(code(`${own}<%= yield(":name") %>`)).toContain(
      '_ob.append(await ((await _(":name"))));',
    );
    expect(code("<% async function* f() { times(1, (i) => { %><%= yield %><% }) } %>")).toContain(
      "(await yield)",
    );
  });

  const emitted = (src: string) => {
    const out = code(src);
    const { diagnostics } = ts.transpileModule(out, { reportDiagnostics: true });
    expect([src, diagnostics?.map((d) => d.messageText)]).toEqual([src, []]);
    return /_ob\.\w+\(await \(([\s\S]*)\)\);/.exec(out)![1].trim();
  };

  it("ends a line comment before the append's closing parenthesis", async () => {
    for (const [tag, value] of [
      ["name // c\n", "name // c"],
      ["name; // c\n", "name // c"],
      ['"http://x"\n', '"http://x"'],
      ["`//${name}`\n", "`//${name}`"],
      ["yield + nope // c\n", "(await yield) + nope // c"],
    ]) {
      expect(emitted(`<%= ${tag}%>`)).toBe(value);
      expect(emitted(`<%== ${tag}%>`)).toBe(value);
    }
    expect(await run("<%= name // c\n %>|<%== name // c\n %>", { name: "x" })).toBe("x|x");
  });

  it("reads a yield followed only by comments as a bare yield", () => {
    for (const [tag, value] of [
      ["yield // c\n", "(await yield) // c"],
      ["yield // (c)\n", "(await yield) // (c)"],
      ["yield; // c\n", "(await yield) // c"],
      ["yield /* c */ ", "(await yield) /* c */"],
      ['yield "a" // c\n', '(await _("a")) // c'],
      ['yield ("a") // (c)\n', '(await _("a")) // (c)'],
      ['yield("a") // c\n', '(await _("a")) // c'],
      ["yield() // c\n", "(await _()) // c"],
      ['yield "http://x" ', '(await _("http://x"))'],
    ]) {
      expect(emitted(`<%= ${tag}%>`)).toBe(value);
    }
  });

  it("lets a line comment with no newline take the append's closing parenthesis", () => {
    for (const tag of ["name // c", "name // c;", "yield // c", 'yield "a" // c', "yield() // c"]) {
      const { diagnostics } = ts.transpileModule(code(`<%= ${tag} %>`), {
        reportDiagnostics: true,
      });
      expect([tag, diagnostics?.[0]?.messageText]).toEqual([tag, "')' expected."]);
    }
  });

  it("keeps a property named yield", () => {
    for (const [tag, value] of [
      ["take({ yield: nope })", "take({ yield: nope })"],
      ["take({ yield /* c */: yield })", "take({ yield /* c */: (await yield) })"],
      ["take({ yield, nope })", "take({ yield: (await yield), nope })"],
      ["take({ nope, yield })", "take({ nope, yield: (await yield) })"],
      ["take({ yield(a) { return a } })", "take({ yield(a) { return a } })"],
      ["take(nope as { yield: string })", "take(nope as { yield: string })"],
      ["nope as { yield(): string }", "nope as { yield(): string }"],
      ["nope as { a: 1; readonly yield: string }", "nope as { a: 1; readonly yield: string }"],
      ["nope as {\n a: 1\n yield: string }", "nope as {\n a: 1\n yield: string }"],
      ["new (class { yield() { return 1 } })()", "new (class { yield() { return 1 } })()"],
      ["new (class { yield()\n { return 1 } })()", "new (class { yield()\n { return 1 } })()"],
      ["new (class { @dec yield() {} })()", "new (class { @dec yield() {} })()"],
      [
        "new (class { @a.b(1) static yield() {} })()",
        "new (class { @a.b(1) static yield() {} })()",
      ],
      ["take({ yield<T>(a: T) { return a } })", "take({ yield<T>(a: T) { return a } })"],
      [
        "take({ async yield<T>(a: T) { return a } })",
        "take({ async yield<T>(a: T) { return a } })",
      ],
      [
        "new (class { yield<T>(a: T) { return a } })()",
        "new (class { yield<T>(a: T) { return a } })()",
      ],
      ["new (class { @dec(f(1)) yield() {} })()", "new (class { @dec(f(1)) yield() {} })()"],
      ["new (class { @(dec) yield() {} })()", "new (class { @(dec) yield() {} })()"],
      [
        "new (class { @dec(f(1)) contentFor(a) {} })()",
        "new (class { @dec(f(1)) contentFor(a) {} })()",
      ],
      ["class { abstract yield(): string }", "class { abstract yield(): string }"],
      ["new (class { a() {} static yield = 1 })()", "new (class { a() {} static yield = 1 })()"],
      [
        "new (class { contentFor(a) { return 1 } })()",
        "new (class { contentFor(a) { return 1 } })()",
      ],
      ["f({ a: b ?\n yield : c })", "f({ a: b ?\n (await yield) : c })"],
      ["take({ a: `${yield}` })", "take({ a: `${(await yield)}` })"],
      ["take({ a: b ? yield : c })", "take({ a: b ? (await yield) : c })"],
      ["a ? yield : b", "a ? (await yield) : b"],
    ]) {
      expect(emitted(`<%= ${tag} %>`)).toBe(value);
    }
    expect(code("<% function f() { %><%= take({ yield(a) { return a } }) %><% } %>")).toContain(
      "take({ yield(a) { return a } })",
    );
  });

  it("keeps the name of a type literal's member, with or without a type", () => {
    for (const tag of [
      "nope as { yield<T>(): T }",
      "nope as { yield() }",
      "nope as { yield }",
      "nope as { yield; a }",
      "nope as {\n yield\n a: 1 }",
      "nope as { contentFor(a) }",
      "nope as { a: 1; b: { yield } }",
      "nope as A | { yield }",
      "nope as Map<string, { yield }>",
      "nope as [A, { yield }]",
      "nope as ({ yield })",
      "nope as () => { yield }",
      "nope as { f(a: { yield }): void }",
      "nope satisfies { yield }",
      "take<{ yield }>(nope)",
      "take((a?: { yield }) => a)",
      "take((a: () => { yield }) => a)",
      "take<B, { yield }>({ a })",
      "take<B, { yield }, D>(a)",
      "take<B, { yield() }>(a)",
      "take<B, { a: new () => C; b: (c: D) => E; yield }>(a)",
      "take<B, { contentFor(a) }>(a)",
      "take<B, { a: { yield() } }>(a)",
      "new Map<string, { yield }>()",
      "nope as C extends D ? { yield } : E",
      "nope as C extends D ? E : { yield }",
      "(a): a is { yield } => a",
    ]) {
      expect(emitted(`<%= ${tag} %>`)).toBe(tag);
    }
    for (const [tag, value] of [
      ["take(a as B, { yield })", "take(a as B, { yield: (await yield) })"],
      ["a as B || { yield }", "a as B || { yield: (await yield) }"],
      ["(a as B)({ yield })", "(a as B)({ yield: (await yield) })"],
      ["a as B ? { yield } : c", "a as B ? { yield: (await yield) } : c"],
      [
        "take(a < b, { x: f(), yield }, c > (d))",
        "take(a < b, { x: f(), yield: (await yield) }, c > (d))",
      ],
      [
        "take(a < b, [{ x: g.h(), yield }], c > (d))",
        "take(a < b, [{ x: g.h(), yield: (await yield) }], c > (d))",
      ],
      ["take(a < b, { yield }, c > d)", "take(a < b, { yield: (await yield) }, c > d)"],
      ["a ? b as C : { yield }", "a ? b as C : { yield: (await yield) }"],
      ["take(a ? b as C : { yield })", "take(a ? b as C : { yield: (await yield) })"],
      ["take(a ? b satisfies C : { yield })", "take(a ? b satisfies C : { yield: (await yield) })"],
      ["take(a ? b as C : { f: { yield } })", "take(a ? b as C : { f: { yield: (await yield) } })"],
      ["take({ a: b as C, d: { yield } })", "take({ a: b as C, d: { yield: (await yield) } })"],
      [
        "take(a ? { yield } : { yield })",
        "take(a ? { yield: (await yield) } : { yield: (await yield) })",
      ],
      [
        'take(async (): Promise<void> => { yield("a") })',
        'take(async (): Promise<void> => { _("a") })',
      ],
      [
        'take((): B => ({ c: f({ yield: 1 }), d: { a: yield("a") } }))',
        'take((): B => ({ c: f({ yield: 1 }), d: { a: _("a") } }))',
      ],
      ["take(a < b, { yield })", "take(a < b, { yield: (await yield) })"],
    ]) {
      expect(emitted(`<%= ${tag} %>`)).toBe(value);
    }
    for (const body of ['if (c) { contentFor("x") }', 'for (const d of c) { contentFor("x") }']) {
      expect(code(`<% const a = b as B\n ${body} %>`)).toContain('{ (await contentFor("x")) }');
    }
  });

  it("keeps a member's name after a decorator with type arguments", () => {
    for (const tag of [
      "new (class { @dec<string>() contentFor(a) {} })()",
      "new (class { @dec<string>() yield() {} })()",
      "new (class { @dec<string, { a: 1 }>() static yield() {} })()",
      "new (class { @dec<() => void>(1) yield = 1 })()",
    ]) {
      expect(emitted(`<%= ${tag} %>`)).toBe(tag);
    }
  });

  it("keeps a flow read in a synchronous method as written", () => {
    for (const [tag, value] of [
      ['take({ foo() { return contentFor("x") } })', 'take({ foo() { return contentFor("x") } })'],
      [
        'new (class { foo() { return contentFor("x") } })()',
        'new (class { foo() { return contentFor("x") } })()',
      ],
      [
        'new (class { get foo(): string { return contentFor("x") } })()',
        'new (class { get foo(): string { return contentFor("x") } })()',
      ],
      ['take({ foo() {}, a: contentFor("x") })', 'take({ foo() {}, a: (await contentFor("x")) })'],
      [
        'take({ async foo() { return contentFor("x") } })',
        'take({ async foo() { return (await contentFor("x")) } })',
      ],
      [
        'take({ foo() { return contentFor("x") } }, contentFor("y"))',
        'take({ foo() { return contentFor("x") } }, (await contentFor("y")))',
      ],
    ]) {
      expect(emitted(`<%= ${tag} %>`)).toBe(value);
    }
  });

  it("calls the layout's block for each section in a synchronous function", () => {
    for (const [tag, emitted] of [
      ['yield("a") + yield("b")', '_("a") + _("b")'],
      ['x + yield("b")', 'x + _("b")'],
      ['yield "a" + yield("b")', '_("a" + _("b"))'],
      ['f(function* () { yield(1) }, yield("b"))', 'f(function* () { yield(1) }, _("b"))'],
      ['f("yield(1)", a.yield(2))', 'f("yield(1)", a.yield(2))'],
    ]) {
      const line = code(`<% function f() { %><%= ${tag} %><% } %>`);
      expect(line.replace(/\s+/g, " ")).toMatch(
        new RegExp(`append\\( ?${emitted.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} ?\\)`),
      );
    }
  });
});

describe("compile errors", () => {
  const raised = (compile: () => unknown): unknown => {
    try {
      compile();
    } catch (error) {
      return error;
    }
    return null;
  };

  it("names the outermost tag left open", () => {
    const error = raised(() => code("<p>\n  <%= f(() => { %>\n<%= g(() => { %>x\n"));
    expect(error).toBeInstanceOf(TseSyntaxError);
    expect(error).toMatchObject({ srcLine: 1, srcCol: 5 });
    expect((error as Error).message).toMatch(/2 block-expr tag\(s\) were never closed/);
  });

  it("names an unknown directive's line", () => {
    const error = raised(() => code("a\n\n<%! nope: 1 !%>"));
    expect(error).toBeInstanceOf(TseSyntaxError);
    expect(error).toMatchObject({ srcLine: 2 });
  });

  it("names a locals signature's line", () => {
    const ast = parse("a\n<%# locals: (title, 1) %>\n");
    const error = raised(() => parseLocalsSignature(ast.localsSignature!, ast.localsLine));
    expect(error).toBeInstanceOf(LocalsSignatureError);
    expect(error).toMatchObject({ srcLine: 1 });
  });
});
