import { beforeEach, describe, expect, it } from "vitest";
import { rbCInteger, rbCNumeric } from "../lib/numeric-class.js";
import { OptionParser } from "../lib/optparse.js";
import { rational } from "../lib/rational.js";

const w = (s: string) => s.split(" ").filter((e) => e !== "");

let opt: OptionParser;
let flag: unknown;
beforeEach(() => {
  opt = new OptionParser();
  flag = "unset";
});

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

describe("TestOptionParserReqArg", () => {
  beforeEach(() => {
    opt.on("--with_underscore=VAL", (x) => (flag = x));
    opt.on("--with-hyphen=VAL", (x) => (flag = x));
    opt.on("-xVAL", "--option=VAL", (x) => (flag = x));
  });

  it("short", async () => {
    await expect(opt.parseBang(w("-x"))).rejects.toThrow(OptionParser.MissingArgument);
    expect([await opt.parseBang(w("-x foo")), flag]).toEqual([[], "foo"]);
    expect([await opt.parseBang(w("-xbar")), flag]).toEqual([[], "bar"]);
    expect([await opt.parseBang(w("-x=")), flag]).toEqual([[], "="]);
  });

  it("abbrev", async () => {
    await expect(opt.parseBang(w("-o"))).rejects.toThrow(OptionParser.MissingArgument);
    expect([await opt.parseBang(w("-o foo")), flag]).toEqual([[], "foo"]);
    expect([await opt.parseBang(w("-obar")), flag]).toEqual([[], "bar"]);
    expect([await opt.parseBang(w("-o=")), flag]).toEqual([[], "="]);
  });

  it("long", async () => {
    await expect(opt.parseBang(w("--opt"))).rejects.toThrow(OptionParser.MissingArgument);
    expect([await opt.parseBang(w("--opt foo")), flag]).toEqual([[], "foo"]);
    expect([await opt.parseBang(w("--opt= foo")), flag]).toEqual([["foo"], ""]);
    expect([await opt.parseBang(w("--opt=foo")), flag]).toEqual([[], "foo"]);
  });

  it("hyphenize", async () => {
    expect([await opt.parseBang(w("--with_underscore foo1")), flag]).toEqual([[], "foo1"]);
    expect([await opt.parseBang(w("--with-underscore foo2")), flag]).toEqual([[], "foo2"]);
    expect([await opt.parseBang(w("--with-hyphen foo3")), flag]).toEqual([[], "foo3"]);
    expect([await opt.parseBang(w("--with_hyphen foo4")), flag]).toEqual([[], "foo4"]);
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
