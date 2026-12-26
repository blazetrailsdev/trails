import { beforeEach, describe, expect, it } from "vitest";
import { rbCFloat, rbCInteger, rbCNumeric } from "../lib/numeric-class.js";
import { OptionParser } from "../lib/optparse.js";
import { rational } from "../lib/rational.js";

const w = (s: string) => s.split(" ").filter((e) => e !== "");

let opt: OptionParser;
let flag: unknown;
beforeEach(() => {
  opt = new OptionParser();
  flag = "unset";
});

const define = (...defs: string[][]) => {
  for (const names of defs) opt.on(...names, (x: unknown) => (flag = x));
};
const parses = async (argv: string, rest: string, value: unknown) => {
  flag = "unset";
  expect(await opt.parseBang(w(argv))).toEqual(w(rest));
  expect(flag).toBe(value);
};
const raises = (argv: string, klass: new (...args: string[]) => Error) =>
  expect(opt.parseBang(w(argv))).rejects.toThrow(klass);

describe("TestOptionParser", () => {
  it("permute", async () => {
    for (const [argv, rest] of [
      ["", ""],
      ["foo bar", "foo bar"],
      ["- foo bar", "- foo bar"],
      ["-- foo bar", "foo bar"],
      ["foo - bar", "foo - bar"],
      ["foo -- bar", "foo bar"],
      ["foo -- --help bar", "foo --help bar"],
    ]) {
      const args = w(argv);
      expect(await opt.permuteBang(args)).toBe(args);
      expect(args).toEqual(w(rest));
      expect(await opt.permute(w(argv))).toEqual(w(rest));
    }
  });

  it("order", async () => {
    for (const argv of [
      "",
      "foo bar",
      "- foo bar",
      "foo - bar",
      "foo -- bar",
      "foo -- --help bar",
    ]) {
      expect(await opt.orderBang(w(argv))).toEqual(w(argv));
      expect(await opt.order(w(argv))).toEqual(w(argv));
    }
    expect(await opt.orderBang(w("-- foo bar"))).toEqual(w("foo bar"));
  });

  it("into", async () => {
    let verbose = false;
    opt.on("-h", "--host=HOST", "hostname");
    opt.on("-p", "--port=PORT", "port", rbCInteger);
    opt.on("-v", "--verbose", () => (verbose = true));
    opt.on("-q", "--quiet", () => true);
    const result = {};
    await opt.parse(w("--host localhost --port 8000 -v"), { into: result });
    expect(result).toEqual({ host: "localhost", port: 8000, verbose: true });
    expect(verbose).toBe(true);
  });
});

describe.each([
  ["Def1", [["-xVAL"], ["--option=VAL"]]],
  ["Def2", [["-x", "--option=VAL"]]],
  ["Def3", [["--option=VAL", "-x"]]],
  ["Def4", [["-xVAL", "--option=VAL"]]],
])("TestOptionParserReqArg::%s", (_, defs) => {
  beforeEach(() => define(["--with_underscore=VAL"], ["--with-hyphen=VAL"], ...defs));

  it("short", async () => {
    await raises("-x", OptionParser.MissingArgument);
    await parses("-x foo", "", "foo");
    await parses("-xbar", "", "bar");
    await parses("-x=", "", "=");
  });

  it("abbrev", async () => {
    await raises("-o", OptionParser.MissingArgument);
    await parses("-o foo", "", "foo");
    await parses("-obar", "", "bar");
    await parses("-o=", "", "=");
  });

  it("long", async () => {
    await raises("--opt", OptionParser.MissingArgument);
    await parses("--opt foo", "", "foo");
    await parses("--opt= foo", "foo", "");
    await parses("--opt=foo", "", "foo");
  });

  it("hyphenize", async () => {
    await parses("--with_underscore foo1", "", "foo1");
    await parses("--with-underscore foo2", "", "foo2");
    await parses("--with-hyphen foo3", "", "foo3");
    await parses("--with_hyphen foo4", "", "foo4");
  });
});

describe("TestOptionParser::WithPattern", () => {
  it("pattern", async () => {
    let [pat, num]: unknown[] = [null, null];
    opt.on("--pattern=VAL", /(\w+)(?:\s*:\s*(\w+))?/, (v) => {
      const [x, y, z] = v as unknown[];
      pat = [x, y, z];
    });
    opt.on("-T NUM", /^[1-4]$/, (n) => (num = n));
    await opt.parseBang(w("--pattern=key:val"));
    expect(pat).toEqual(w("key:val key val"));
    await opt.parseBang(w("-T 4"));
    expect(num).toBe("4");
  });
});

describe("TestOptionParserOptArg", () => {
  beforeEach(() =>
    define(["-x[VAL]"], ["--option[=VAL]"], ["--with_underscore[=VAL]"], ["--with-hyphen[=VAL]"]),
  );

  it("short", async () => {
    await parses("-x", "", null);
    await parses("-x foo", "foo", null);
    await parses("-xfoo", "", "foo");
    await parses("-x=", "", "=");
  });

  it("abbrev", async () => {
    await parses("-o", "", null);
    await parses("-o foo", "foo", null);
    await parses("-ofoo", "", "foo");
    await parses("-o=", "", "=");
  });

  it("long", async () => {
    await parses("--opt", "", null);
    await parses("--opt= foo", "foo", "");
    await parses("--opt=foo", "", "foo");
    await parses("--opt foo", "foo", null);
  });

  it("hyphenize", async () => {
    await parses("--with_underscore=foo1", "", "foo1");
    await parses("--with-underscore=foo2", "", "foo2");
    await parses("--with-hyphen=foo3", "", "foo3");
    await parses("--with_hyphen=foo4", "", "foo4");
  });
});

describe("TestOptionParserPlaceArg", () => {
  let topt: unknown;
  beforeEach(() => {
    define(["-x [VAL]"], ["--option [VAL]"], ["--with_underscore=VAL"], ["--with-hyphen=VAL"]);
    opt.on("-T [level]", /^[0-4]$/m, rbCInteger, (x) => (topt = x));
    topt = null;
    opt.on("-n", () => {});
  });

  it("short", async () => {
    await parses("-x -n", "", null);
    await parses("-x -", "", "-");
    await parses("-x foo", "", "foo");
    await parses("-xbar", "", "bar");
    await parses("-x=", "", "=");
  });

  it("abbrev", async () => {
    await parses("-o -n", "", null);
    await parses("-o -", "", "-");
    await parses("-o foo", "", "foo");
    await parses("-obar", "", "bar");
    await parses("-o=", "", "=");
  });

  it("long", async () => {
    await parses("--opt -n", "", null);
    await parses("--opt -", "", "-");
    await parses("--opt= foo", "foo", "");
    await parses("--opt=foo", "", "foo");
    await parses("--opt bar", "", "bar");
  });

  it("hyphenize", async () => {
    await parses("--with_underscore=foo1", "", "foo1");
    await parses("--with-underscore=foo2", "", "foo2");
    await parses("--with-hyphen=foo3", "", "foo3");
    await parses("--with_hyphen=foo4", "", "foo4");
  });

  it("conv", async () => {
    expect(await opt.parseBang(w("-T te.rb"))).toEqual(w("te.rb"));
    expect(topt).toBeNull();
    expect(await opt.parseBang(w("-T1 te.rb"))).toEqual(w("te.rb"));
    expect(topt).toBe(1);
  });
});

describe.each([
  ["Def1", [["-x"], ["--option"]]],
  ["Def2", [["-x", "--option"]]],
])("TestOptionParserNoArg::%s", (_, defs) => {
  beforeEach(() => define(["--with_underscore"], ["--with-hyphen"], ...defs));

  it("short", async () => {
    await raises("-xq", OptionParser.InvalidOption);
    await parses("-x", "", true);
    await parses("-x foo", "foo", true);
  });

  it("abbrev", async () => {
    await raises("-oq", OptionParser.InvalidOption);
    await parses("-o", "", true);
    flag = null;
    await raises("-O", OptionParser.InvalidOption);
    expect(flag).toBeNull();
    await parses("-o foo", "foo", true);
  });

  it("long", async () => {
    await raises("--option=x", OptionParser.NeedlessArgument);
    await parses("--opt", "", true);
    await parses("--opt foo", "foo", true);
  });

  it("ambiguous", async () => {
    opt.on("--open", () => {});
    await raises("--op", OptionParser.AmbiguousOption);
    await raises("-o", OptionParser.AmbiguousOption);
    await parses("--opt", "", true);
  });

  it("hyphenize", async () => {
    await parses("--with_underscore", "", true);
    await parses("--with-underscore", "", true);
    await parses("--with-hyphen", "", true);
    await parses("--with_hyphen", "", true);
  });
});

describe("TestOptionParserSummaryTest", () => {
  it("short clash", async () => {
    let r = "";
    const o = new OptionParser();
    o.on("-f", "--first-option", "description 1", "description 2", () => (r = "first-option"));
    o.on("-t", "--test-option", () => (r = "test-option"));
    o.on("-t", "--another-test-option", () => (r = "another-test-option"));
    o.separator("this is\nseparator");
    o.on("-l", "--last-option", () => (r = "last-option"));
    const s = o.summarize();
    await o.parse(["-t"]);
    expect(s.filter((l) => /^\s*-t,/.test(l))[0]).toMatch(new RegExp(`--${r}`));
    expect(s[0]).toMatch(/first-option/);
    expect(s[0]).toMatch(/description 1/);
    expect(s[1]).toMatch(/description 2/);
    expect(s.at(-1)).toMatch(/last-option/);
  });

  it("very long without short", () => {
    const o = new OptionParser();
    o.on("", "--long-long-option-param-without-short", "Error desc", () => {});
    o.on("", "--long-option-param", "Long desc", () => {});
    o.on("-a", "--long-long-option-param-with-short", "Normal description", () => {});
    const long = "--long-long-option-param-without-short-but-with-desc";
    o.on("", long, "Description of the long long param", () => {});
    const s = o.summarize();
    expect(s[0]).toMatch(/^\s*--long-long-option-param-without-short$/m);
    expect(s[1]).toMatch(/^\s*Error desc$/m);
    expect(s[2]).toMatch(/^\s*--long-option-param\s+Long desc$/m);
    expect(s[3]).toMatch(/^\s*-a\s+Normal description$/m);
    expect(s[4]).toMatch(/^\s*--long-long-option-param-with-short$/m);
    expect(s[5]).toMatch(/^\s*--long-long-option-param-without-short-but-with-desc$/m);
    expect(s[6]).toMatch(/^\s*Description of the long long param$/m);
  });

  it("ver", () => {
    const o = new OptionParser("foo bar");
    o.programName = "foo";
    expect([o.version, o.release, o.ver()]).toEqual([null, null, null]);
    o.version = [0, 1];
    expect(o.ver()).toBe("foo 0.1");
    o.release = "rel";
    expect(o.ver()).toBe("foo 0.1 (rel)");
  });
});

describe("TestOptionParserAcceptable", () => {
  const good = async (name: string, arg: string, value: unknown) => {
    expect(await opt.parseBang([name, arg])).toEqual([]);
    expect(flag).toEqual(value);
  };
  const bad = (name: string, arg: string) =>
    expect(opt.parseBang([name, arg])).rejects.toThrow(new OptionParser.InvalidArgument(name, arg));

  it("integer", async () => {
    opt.on("--integer VAL", rbCInteger, (v) => (flag = v));
    await good("--integer", "0", 0);
    await good("--integer", "0b10", 2);
    await good("--integer", "077", 63);
    await good("--integer", "10", 10);
    await good("--integer", "0x3", 3);
    for (const arg of ["0b", "09", "0x", "1234xyz"]) await bad("--integer", arg);
  });

  it("float", async () => {
    opt.on("--float VAL", rbCFloat, (v) => (flag = Number(v)));
    await good("--float", "0", 0);
    await good("--float", "0.0", 0);
    await good("--float", "1.2", 1.2);
    await good("--float", "1E2", 100);
    await good("--float", "1E-2", 0.01);
    for (const arg of ["0e", "1.234xyz"]) await bad("--float", arg);
  });

  it("numeric", async () => {
    opt.on("--numeric VAL", rbCNumeric, (v) => (flag = v));
    await good("--numeric", "0", 0);
    await good("--numeric", "0/1", rational(0));
    await good("--numeric", "1/2", rational(1, 2));
    await good("--numeric", "010", 8);
    await good("--numeric", "1.2", 1.2);
    await good("--numeric", "1.2/2.3", rational(12, 23));
    for (const arg of ["1/", "12/34xyz", "12x/34yz"]) await bad("--numeric", arg);
  });
});
