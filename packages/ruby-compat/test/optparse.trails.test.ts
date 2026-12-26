import { describe, expect, it } from "vitest";
import { kernelThrow } from "../lib/kernel-catch.js";
import { rbCFloat, rbCInteger, rbCNumeric } from "../lib/numeric-class.js";
import { OptionParser } from "../lib/optparse.js";
import { ARGV } from "../lib/process-adapter.js";

describe("TestOptionParserSummaryTest", () => {
  it("banner", () => {
    const o = new OptionParser("foo bar");
    expect(o.banner).toBe("foo bar");
  });

  it("banner from progname", () => {
    const o = new OptionParser();
    o.programName = "foobar";
    expect(o.toString()).toBe("Usage: foobar [options]\n");
  });

  it("default banner lists a nonswitch description", () => {
    const o = new OptionParser();
    o.programName = "foobar";
    o.on("FILE", () => {});
    expect(o.banner).toBe("Usage: foobar [options] [FILE]...");
  });
});

describe("OptionParser#summarize", () => {
  it("lists a name repeated in one switch once", () => {
    expect(new OptionParser().on("-a", "-a").summarize()).toEqual(["    -a\n"]);
  });
});

describe("OptionParser::Switch::NoArgument", () => {
  it("converts nil when the switch names a class", async () => {
    const o = new OptionParser();
    o.on("-i", rbCInteger).on("-f", rbCFloat).on("-n", rbCNumeric).on("-x");
    const into = {};
    await o.parse(["-i", "-f", "-x"], { into });
    expect(into).toEqual({ i: null, f: null, x: true });
    await expect(o.parse(["-n"])).rejects.toThrow("can't convert nil into Integer");
  });
});

describe("OptionParser#default_argv", () => {
  it("is ARGV, which only the bang forms read", async () => {
    const o = new OptionParser();
    expect(o.defaultArgv).toBe(ARGV);
    o.defaultArgv = ["foo"];
    expect([await o.order(), await o.permute(), await o.parse()]).toEqual([[], [], []]);
    expect(await o.parseBang()).toEqual(["foo"]);
  });
});

describe("OptionParser#search", () => {
  it("answers the switch, whose class says whether it takes a value", () => {
    const o = new OptionParser();
    o.on("--host HOST").on("--quiet");
    expect(o.search("long", "host")).toBeInstanceOf(OptionParser.Switch.RequiredArgument);
    expect(o.search("long", "quiet")).toBeInstanceOf(OptionParser.Switch.NoArgument);
    expect(o.search("long", "help")).toBeInstanceOf(OptionParser.Switch);
    expect(o.search("short", "x")).toBeNull();
  });
});

describe("OptionParser DefaultList", () => {
  it("terminates option parsing at --", async () => {
    const o = new OptionParser();
    let seen = false;
    o.on("-v", "--verbose", () => {
      seen = true;
    });
    expect(await o.parse(["a", "--", "-v", "b"])).toEqual(["a", "-v", "b"]);
    expect(seen).toBe(false);
  });

  it("completes an abbreviated long option and raises on an ambiguous one", async () => {
    const o = new OptionParser();
    const got: unknown[] = [];
    o.on("--verbose", (v) => got.push(["verbose", v]));
    o.on("--version", (v) => got.push(["version", v]));
    o.on("--quiet", (v) => got.push(["quiet", v]));
    await o.parse(["--qu", "--verb"]);
    expect(got).toEqual([
      ["quiet", true],
      ["verbose", true],
    ]);
    await expect(o.parse(["--ver"])).rejects.toBeInstanceOf(OptionParser.AmbiguousOption);
  });

  it("passes a bare - through as a non-option", async () => {
    const o = new OptionParser();
    expect(await o.parse(["-"])).toEqual(["-"]);
  });

  it("completes a short switch against the long options when no short one matches", async () => {
    const o = new OptionParser();
    const got: unknown[] = [];
    o.on("--quiet", (v) => got.push(v));
    await o.parse(["-q"]);
    expect(got).toEqual([true]);
  });
});

describe("OptionParser#make_switch with a Regexp", () => {
  const R = /(\w+)(?::(\w+))?/;
  const parse = async (argv: string[], ...opts: Parameters<OptionParser["on"]>) => {
    let value: unknown = "unset";
    const rest = await new OptionParser().on(...opts, (v: unknown) => (value = v)).parse(argv);
    return [value, rest];
  };

  it("converts with whichever of the pattern, class and switch comes last", async () => {
    expect(await parse(["-xa:b"], R, "-xV")).toEqual(["a:b", []]);
    expect(await parse(["-xa:b"], "-xV", R)).toEqual([["a:b", "a", "b"], []]);
    expect(await parse(["-xa"], "-xV", R)).toEqual([["a", "a", null], []]);
    expect(await parse(["-xa:b"], "-yV", R, "-xV")).toEqual([["a:b", "a", "b"], []]);
    expect(await parse(["-x4"], "-xV", rbCInteger, /\d/)).toEqual(["4", []]);
    expect(await parse(["-x4"], "-xV", /\d/, rbCInteger)).toEqual([4, []]);
    expect(await parse(["-x"], "-x", R)).toEqual([true, []]);
    expect(await parse(["-x"], "-x[V]", R)).toEqual([null, []]);
    await expect(parse(["-x9"], "-xV", /[0-4]/, rbCInteger)).rejects.toThrow(
      "invalid argument: -x9",
    );
  });

  it("yields a non-option argument the pattern matches when no switch is named", async () => {
    expect(await parse(["a", "5"], /\d/)).toEqual(["5", ["a", "5"]]);
    expect(await parse(["-5"], /\d/, "=V")).toEqual(["5", []]);
    await expect(parse(["-5"], /\d/)).rejects.toThrow("invalid option: -5");
  });

  it("yields the remaining arguments when neither a switch nor a pattern is named", async () => {
    expect(await parse(["a", "5"], "d")).toEqual([undefined, ["a", "5"]]);
    const got: unknown[] = [];
    await new OptionParser().on("d", (...a: unknown[]) => got.push(a)).order(["a", "5"]);
    expect(got).toEqual([["a", "5"]]);
  });

  it("raises on a pattern or type given twice and on a pattern with no switch", () => {
    const o = new OptionParser();
    expect(() => o.on("-xV", /\d/, /a/)).toThrow("argument pattern given twice: ");
    expect(() => o.on("-xV", /\d/, /\d/)).not.toThrow();
    expect(() => o.on("-xV", rbCInteger, rbCFloat)).toThrow("argument type given twice: Float");
    expect(() => o.on(rbCInteger, "-xV")).toThrow("argument type given twice: NilClass");
    expect(() => o.on("d", /\d/)).toThrow("no switch given");
    expect(() => o.on("-xV", "--ex [V]")).toThrow(
      " [V]: incompatible argument styles\n  OptionParser::Switch::RequiredArgument, OptionParser::Switch::PlacedArgument",
    );
  });

  it("replaces a switch defined by an equal pattern", async () => {
    const got: string[] = [];
    const o = new OptionParser().on(/x/, () => got.push("a")).on(/x/, () => got.push("b"));
    await o.parse(["x"]);
    expect(got).toEqual(["b"]);
  });

  it("matches a global or sticky pattern afresh on each parse", async () => {
    for (const pattern of [/a+/g, /a+/y]) {
      const got: unknown[] = [];
      const o = new OptionParser().on("-xV", pattern, (v) => got.push(v));
      await o.parse(["-xaa"]);
      await o.parse(["-xaa"]);
      expect(got).toEqual(["aa", "aa"]);
    }
  });

  it("drops a non-option argument whose block throws :prune", async () => {
    const o = new OptionParser().on(/x/, () => kernelThrow("prune"));
    expect(await o.parse(["a", "x", "b"])).toEqual(["a", "b"]);
  });

  it("lists a description with no switch", () => {
    const o = new OptionParser().on("d1", "d2").on("-a", "A");
    expect(o.summarize()).toEqual(["d1\n", "d2\n", `    ${"-a".padEnd(32)} A\n`]);
  });
});
