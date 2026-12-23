import { describe, expect, it } from "vitest";
import { OptionParser } from "../lib/optparse.js";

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

describe("OptionParser#help", () => {
  it("summarizes switches, wrapped descriptions and separators as MRI does", () => {
    const o = new OptionParser("foo");
    o.on("-f", "--first-option", "description 1", "description 2");
    o.on("--long-long-option-param-without-short", "Error desc");
    o.separator("this is\nseparator");
    o.on("-l", "--last_option=VAL", "last");
    expect(o.help()).toBe(
      "foo\n" +
        "    -f, --first-option               description 1\n" +
        "                                     description 2\n" +
        "        --long-long-option-param-without-short\n" +
        "                                     Error desc\n" +
        "this is\nseparator\n" +
        "    -l, --last_option=VAL            last\n",
    );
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
