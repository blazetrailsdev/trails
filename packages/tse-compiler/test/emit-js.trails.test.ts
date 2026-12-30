import { block, rbBlockGivenP } from "@blazetrails/ruby-compat";
import ts from "typescript-5";
import { describe, expect, it } from "vitest";
import { BLOCK_MARK, compileJs } from "../lib/emit-js.js";
import { TseSyntaxError } from "../lib/lexer.js";
import { LocalsSignatureError, parseLocalsSignature } from "../lib/parse-locals.js";
import { parse } from "../lib/parser.js";

const code = (src: string) => compileJs(src, { async: true }).code;

async function run(src: string, locals: Record<string, unknown>): Promise<string> {
  const scope: Record<string, unknown> = { [BLOCK_MARK]: block, ...locals };
  const { outputText } = ts.transpileModule(code(src), {
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
  });
  const body = outputText.replace(/^export default /m, "return ");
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
  const later = async (value: unknown) => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    return value;
  };
  const times = (n: number, block: (i: number) => unknown) => {
    for (let i = 0; i < n; i++) block(i);
    return "T";
  };
  const atimes = async (n: number, block: (i: number) => unknown) => {
    for (let i = 0; i < n; i++) await block(i);
    return "A";
  };
  const fail = async () => {
    throw new Error("boom");
  };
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
    af: async (o: Record<string, () => unknown>) => {
      for (const block of Object.values(o)) await block();
      return "F";
    },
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
      given: boolean;
      constructor(block?: () => unknown) {
        this.given = block !== undefined;
        block?.();
      }
      atimes = atimes;
    },
  };
  const L = "(i) => { %><%= later(i) %><% }";

  it.each([
    [`<% const h = times(2, ${L}) %>|<%= h %>`, "01|T"],
    [`<% const h = atimes(2, ${L}) %>|<%= h.length %><%= h %>`, "01|1A"],
    [`<% const h = await atimes(2, ${L}) %>|<%= h %>`, "01|A"],
    [`<% yes && times(2, ${L}) %>`, "01"],
    [`<% yes && atimes(2, ${L}) %>`, "01"],
    [`<% no || atimes(2, ${L}) %>`, "01"],
    [`<% yes ? atimes(2, ${L}) : 0 %>`, "01"],
    [`<% view.times(2, ${L}) %>`, "01"],
    [`<% view.self().atimes(2, ${L}) %>`, "01"],
    [`<% view\n  .self()\n  .atimes(2, ${L}) %>`, "01"],
    [`<% view.atimes(2, function (i) { %><%= later(i) %><% }) %>`, "01"],
    ["<% f({ a: () => { %><%= later(1) %><% } }) %>", "1"],
    ["<% f({ a: () => { %><%= later(1) %><% }, b: () => { %><%= later(2) %><% } }) %>", "12"],
    ["<% af({ a: () => { %><%= later(1) %><% }, b: () => { %>b<% } }) %>", "1b"],
    ["<% two(() => { %><%= later(1) %><% }, () => { %><%= later(2) %><% }) %>", "12"],
    ["<% raw(two(() => { %><%= later(1) %><% }, () => { %><%= later(2) %><% })) %>", "12"],
    [`<% if (yes) atimes(2, ${L}) %>`, "01"],
    [`<% if (no) done(); else atimes(2, ${L}) %>`, "01"],
    [`<% if (yes) atimes(2, ${L}) %><% else done() %>`, "01"],
    [`<% if (yes) xs.forEach(${L}) %>`, "123"],
    [`<% switch (1) { case 1: atimes(2, ${L}) } %>`, "01"],
    [`<% if (yes) { return atimes(2, ${L}) } %>x`, "01"],
    [`<% if (view.atimes(2, ${L}) === "A") { %>y<% } %>`, "01y"],
    [`<% done()\n view.atimes(2, ${L})\n done() %>`, "01"],
    [`<% const a = 1\n view.atimes(a, ${L}) %>`, "0"],
    [`<% const h = raw(atimes(2, ${L})) + times(1, ${L}) %>|<%= h %>`, "010|AT"],
    [`<%= raw(atimes(2, ${L})) %>`, "01A"],
    [`<%= raw(await atimes(2, ${L})) %>`, "01A"],
    [`<%= li(() => { view.atimes(2, ${L}) }) %>`, "01L"],
    [`<%= li(() => { %><% const h = atimes(2, ${L}) %><%= h %><% }) %>`, "01AL"],
    [`<% atimes(2, (j) => { %>(<% const h = view.atimes(2, ${L}) %>)<% }) %>`, "(01)(01)"],
    [
      "<% view.times(2, (j) => { %>(<% const h = times(2, (i) => { %>x<% }) %>)<% }) %>",
      "(xx)(xx)",
    ],
    ["<% const h = pick(xs, (x) => { %>.<% return x > 1 }) %><%= h %>", "...2,3"],
    ["<% const h = pick(xs, (x) => { %>.<% if (x > 2) { return true } }) %><%= h %>", "...3"],
    ["<% const h = pick(xs, (x) => { %>.<% return x, x > 1 }) %><%= h %>", "...2,3"],
    [
      "<% const h = pick(xs, (x) => { %>.<% [1].some((y) => { return y }); return(x > 1) }) %><%= h %>",
      "...2,3",
    ],
    [
      "<% const h = pick(xs, (x) => { %>.<% if (x > 1) return [1, x].length > 1; }) %><%= h %>",
      "...2,3",
    ],
    ["<% const h = xs.some((x) => { %>.<% return x > 1 }) %><%= h %>", "..true"],
    [`<% const e = "😀😀"; /* ( */ const h = raw(atimes(2, ${L})) %><%= e + h %>`, "01😀😀A"],
    ['<% const h = pick(xs, (x) => { %>.<% "😀"; /* { */ return x > 1 }) %><%= h %>', "...2,3"],
    ["<% const h = raw(xs.filter((x) => { %>.<% return x > 1 })) %><%= h %>", "...2,3"],
    ["<% const h = xs.map((x) => { return times(1, () => { %>.<% }) }) %><%= h %>", "...T,T,T"],
    ["<% const h = rescue(() => { %><% throwsNow() %><% }) %><%= h %>", "R"],
    ["<% const g = (x) => { %><%= x %><% }; g(1); g(2) %>", "12"],
    ["<% const g = (x) => times(1, () => { %><%= x %><% }); g(1) %>", "1"],
    [`<% const e = xs.map((x) => x * 2); view.atimes(1, ${L}) %><%= e %>`, "02,4,6"],
  ])("%s", async (src, html) => {
    expect(await run(src, locals)).toBe(html);
  });

  const X = "() => { %>x<% }";
  const T = `times(1, ${X})`;

  it.each([
    [`<% if (no)\n view.times(1, ${X}) %>`, ""],
    [`<% if (yes)\n view.times(1, ${X}) %>`, "x"],
    [`<% const h = \`<\${new Foo().atimes(1, ${L})}>\` %><%= h %>`, "0<A>"],
    [`<% if (yes) (yes ? times : done)(1, ${X}) %>`, "x"],
    [`<% if (no)\n times(1, ${X}) %>`, ""],
    [`<% while (no)\n view.times(1, ${X}) %>`, ""],
    [`<% for (const q of xs)\n atimes(1, ${X}) %>`, "xxx"],
    [`<% for (const q of xs)\n // c\n if (q > 1)\n atimes(1, ${X}) %>`, "xx"],
    [`<% if (yes)\n done()\n else\n view.times(1, ${X}) %>`, ""],
    [`<% do\n view.times(1, ${X})\n while (no) %>`, "x"],
    [`<% const g = function (x) { %>f<% }\n view.times(1, ${X}) %>`, "x"],
    [`<% const g = function (x) { %>f<% } %><% view.times(1, ${X}) %>`, "x"],
    [`<% let q = 1\n /* c */ view.times(1, ${X}) %>`, "x"],
    [`<% let q = done()\n view.times(1, ${X}) %>`, "x"],
    [`<% let q = xs!\n view.times(1, ${X}) %>`, "x"],
    [`<% const r = /x/\n times(1, ${X}) %>`, "x"],
    ['<% if (id({ class: "x" })) { %><%= later(1) %><% } %>', "1"],
    ['<% const o = { class: "a" }\n if (yes) { %><%= later(1) %><% } %>', "1"],
    ['<% const s = "a function"\n if (yes) { %><%= later(1) %><% } %>', "1"],
    ['<% const s = "class"\n for (const q of xs) { %><%= later(q) %><% } %>', "123"],
    ["<% class K {} if (yes) { %><%= later(1) %><% } %>", "1"],
    ["<% switch (1) { case id(1): try { %><%= later(1) %><% } catch {} } %>", "1"],
    ["<% switch (1) { case id(1): do { %><%= later(1) %><% } while (no) } %>", "1"],
    [`<% atimes(1, () => { %><%= fail() %><% }).catch(() => done()) %>z`, "z"],
    [`<% const h = await atimes(1, ${X}).then((x) => x + 1) %><%= h %>`, "xA1"],
    [`<% const h = atimes(1, ${L}).then((x) => x + 1).finally(done).length %><%= h %>`, "02"],
  ])("keeps the statements of %s", async (src, html) => {
    expect(await run(src, locals)).toBe(html);
  });

  it.each([
    [`<% const h = none?.atimes(1, ${X}).length %><%= h %>`, "undefined"],
    [`<% const h = none?.atimes(1, ${X}) /* c */ .length %><%= h %>`, "undefined"],
    [`<% const h = none?.atimes(1, ${X}) // c\n .length %><%= h %>`, "undefined"],
    [`<% const h = none?.atimes(1, ${X}).foo.bar %><%= h %>`, "undefined"],
    [`<% const h = none?.a.atimes(1, ${X})[0] %><%= h %>`, "undefined"],
    [`<% const h = none?.atimes(1, ${X})!.length %><%= h %>`, "undefined"],
    [`<% const h = view?.atimes(2, ${L}).length %><%= h %>`, "011"],
    [`<% view.atimes?.(2, ${L}) %>`, "01"],
    [`<% view.atimes!(2, ${L}) %>`, "01"],
    [`<% view!.atimes(2, ${L}) %>`, "01"],
    [`<% atimes<number>(2, ${L}) %>`, "01"],
    [`<% view.atimes<Record<string, () => void>>(2, ${L}) %>`, "01"],
    [`<% const h = new Foo().atimes(2, ${L}) %><%= h %>`, "01A"],
    [`<% const f = new Foo(${X}) %><%= f.given %>`, "xtrue"],
    [`<% const h = xs.some((x) => x > 2) && !(atimes(1, ${L})) %><%= h %>`, "0false"],
  ])("awaits the call of %s", async (src, html) => {
    expect(await run(src, locals)).toBe(html);
  });

  it.each([
    [`<% const o = { m() { return ${T} } }; %><%= o.m() %>`, "xT"],
    [`<% const o = { get m() { return ${T} } }; %><%= o.m %>`, "xT"],
    [`<% const o = { ["m"](a, b = raw(2)): string { return ${T} } }; %><%= o.m() %>`, "xT"],
    [`<% class K { m() { return ${T} } } %><%= new K().m() %>`, "xT"],
    [`<% class K { p = ${T} } %><%= new K().p %>`, "xT"],
    [`<% class K { static p = ${T} } %><%= K.p %>`, "xT"],
    [`<% class K { m() { %>m<% }\n p = ${T} } %><%= new K().p %>`, "xT"],
    [`<% function g(x: number): string { return ${T} } %><%= g(1) %>`, "xT"],
    [`<% function g(x: number): { a: string } { return { a: ${T} } } %><%= g(1).a %>`, "xT"],
    [`<% const g = (x: number): string => { return ${T} }; %><%= g(1) %>`, "xT"],
    [`<% function g(x = ${T}) { return x } %><%= g() %>`, "xT"],
    [`<% const g = (x = ${T}) => x %><%= g() %>`, "xT"],
    [`<% const g = (x = ${T}): string => x %><%= g() %>`, "xT"],
    [`<% const o = { m(x = ${T}) { return x } }; %><%= o.m() %>`, "xT"],
    [`<% const g = (r) => id<Record<string, number>>(${T}); %><%= g(1) %>`, "xT"],
    [
      `<% const o = { async m() { %><%= later(1) %><% return atimes(2, ${L}) } }; %><%= o.m() %>`,
      "101A",
    ],
    ["<% class K { async m() { %><%= later(1) %><% } } %><%= new K().m() %>", "1undefined"],
    ["<% class K { static async m() { if (yes) { %><%= later(1) %><% } } } %><% K.m() %>", "1"],
    ["<% const o = { async m<T>(a: T) { %><%= later(a) %><% } }; %><% o.m(1) %>", "1"],
  ])("keeps the function of %s synchronous", async (src, html) => {
    expect(await run(src, locals)).toBe(html);
  });

  it.each([
    ["return { a: 1 } as Record<string, number>", '{"a":1}'],
    ["return id<Record<string, number>>(4)", "4"],
    ["return new Map<string, Array<number>>([]).size", "0"],
    ["return 1, 2 // c\n", "2"],
    ['if (id({ class: "a" })) { return 5 } return 6', "5"],
    ["switch (1) { case id(1): try { return 5 } catch {} }", "5"],
    ["return 1 < 2, times(1, () => { %>x<% })", 'x"T"'],
    ["return id<Record<string, number>>({ a: 1 }), times(1, () => { %>x<% });", 'x"T"'],
    ["return times(1, () => { %>x<% }) + 'q', 3", "x3"],
    ["return 1, times(1, () => { %>x<% }), 3 // c\n", "x3"],
    ["return 5;", "5"],
    ["return { a: [1, 2] }", '{"a":[1,2]}'],
    ["return xs\n .length\n", "3"],
    ["if (no) return 1\n return 2", "2"],
    ["const t = { f(): number { return 1 } }; t.f()", "undefined"],
    ['const t = { ["f"]() { return 1 } }; t.f()', "undefined"],
    ["const t = { f(a, b = id(2)) { return 1 } }; t.f()", "undefined"],
    ["class K { get f(): number { return 1 } } new K().f", "undefined"],
  ])("answers a block that ends in %s", async (body, answer) => {
    const src = `<% const h = val(() => { %>x<% ${body} }) %><%= JSON.stringify(h) %>`;
    expect(await run(src, locals)).toBe(`x${answer}`);
  });

  it.each([
    ["<%= xs.some((x) => { %>.<% return x > 9 }) %>", "...false"],
    ["<%= xs.map((x) => { %>.<% return x + 1 }) %>", "...2,3,4"],
    ["<%== xs.map((x) => { %>.<% return x + 1 }) %>", "...2,3,4"],
    ["<%= raw(xs.filter((x) => { %>.<% return x > 1 })) %>", "...2,3"],
    ["<% yes && done(yes ? times(1, () => { %>x<% }) : (y) => y) %>", "x"],
    [
      "<% const h = val(() => { %>x<% return id<number>(times(1, () => { %>y<% })) }) %><%= h %>",
      "xyT",
    ],
    ["<% const h = 1 < 2 && 3 > (times(1, () => { %>x<% }), 2) %><%= h %>", "xtrue"],
  ])("gives the call its answers in %s", async (src, html) => {
    expect(await run(src, locals)).toBe(html);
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
    const rescued = async (block: () => unknown) => {
      try {
        await later(1);
        await block();
      } catch {
        return "R";
      }
      return "";
    };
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

  it("compiles a comment after a block opener", async () => {
    expect(await run("<%= li(() => { /* c */ %>q<% }) %>", locals)).toBe("qL");
    expect(await run("<%= li(() => { // c\n %>q<% }) %>", locals)).toBe("qL");
    expect(await run("<%== li(() => { /* c */ %>q<% }) %>", locals)).toBe("qL");
  });

  it("appends a raw block tag's value unescaped", async () => {
    expect(await run("<%== li(() => { %>q<% }) %>END", locals)).toBe("qLEND");
    for (const async of [true, false]) {
      const raw = compileJs("<%== li(() => { %>q<% }) %>", { async }).code;
      expect(raw).toContain("_ob.safeExprAppend(");
      const escaped = compileJs("<%= li(() => { %>q<% }) %>", { async }).code;
      expect(escaped).not.toContain("safeExprAppend(");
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
