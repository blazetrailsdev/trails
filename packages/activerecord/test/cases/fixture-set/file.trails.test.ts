import { describe, it, expect } from "vitest";
import { File as RubyFile } from "@blazetrails/ruby-compat/file";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Tempfile } from "@blazetrails/ruby-compat/tempfile";
import { ConfigurationFile } from "@blazetrails/activesupport/configuration-file";

import { File } from "../../../lib/fixture-set/file.js";
import { RenderContext } from "../../../lib/fixture-set/render-context.js";
import { FixtureSet, FormatError } from "../../../lib/fixtures.js";

function tmpYaml<T>(name: [string, string], contents: string, block: (t: Tempfile) => T): T {
  const t = Tempfile.new(name);
  t.binmode();
  t.write(contents);
  t.close();
  try {
    return block(t);
  } finally {
    t.close(true);
  }
}

describe("FixtureSet::File ordered maps (trails)", () => {
  it("accepts a !!omap document and keeps its entry order", () => {
    const yaml = "--- !!omap\n- two:\n    name: b\n- one:\n    name: a\n";
    tmpYaml(["omap", "yml"], yaml, (t) => {
      expect(File.open(t.path()!, (fh) => [...fh])).toEqualRuby([
        ["two", new Map<string, unknown>([["name", "b"]])],
        ["one", new Map<string, unknown>([["name", "a"]])],
      ]);
    });
  });

  it("answers a YAML row as the Hash the parser built, and a config row from one", () => {
    const yaml = "_fixture:\n  model_class: Account\n  ignore: [a]\none:\n  name: a\n";
    tmpYaml(["rows", "yml"], yaml, (t) => {
      File.open(t.path()!, (fh) => {
        expect([...fh]).toEqualRuby([["one", new Map<string, unknown>([["name", "a"]])]]);
        expect(([...fh][0] as [string, unknown])[1]).toBeInstanceOf(Hash);
        expect(fh.modelClass).toBe("Account");
        expect(fh.ignoredFixtures).toEqual(["a"]);
      });
    });
  });

  it("rejects an unknown key in a YAML config row", () => {
    tmpYaml(["config", "yml"], "_fixture:\n  bogus: 1\none:\n  name: a\n", (t) => {
      expect(() => File.open(t.path()!, (fh) => fh.modelClass)).toThrow(
        /Invalid `_fixture` section: Unknown key/,
      );
    });
  });

  it("still rejects a !!omap whose row is not a hash", () => {
    tmpYaml(["omap", "yml"], "--- !!omap\n- one: two\n", (t) => {
      expect(() => File.open(t.path()!, (fh) => [...fh])).toThrow(/fixture key is not a hash/);
    });
  });
});

describe("FixtureSet::File#validate (trails)", () => {
  it("inspects an invalid integer key as an Integer", () => {
    tmpYaml(["integer-key", "yml"], "1: two\nthree: four\n", (t) => {
      expect(() => File.open(t.path()!, (fh) => [...fh])).toThrow(
        new FormatError(`fixture key is not a hash: ${t.path()}, keys: [1, "three"]`),
      );
    });
  });
});

describe("FixtureSet::File#each (trails)", () => {
  it("answers a fresh iterator that does not expose the backing rows", () => {
    const path = RubyFile.join(new URL(".", import.meta.url).pathname, "test-data/accounts.yml");
    const fh = File.open(path);
    expect([...fh]).toHaveLength(6);
    expect([...fh]).toHaveLength(6);
    expect(Array.isArray(fh[Symbol.iterator]())).toBe(false);
  });
});

describe("FixtureSet::RenderContext#binary (trails)", () => {
  it("renders a file's bytes as a strict-base64 !!binary scalar", () => {
    const blob = Tempfile.new(["blob", "bin"]);
    blob.close();
    RubyFile.binwrite(blob.path()!, "Hello");
    try {
      expect(new (RenderContext.createSubclass())().binary(blob.path()!)).toBe(
        '!!binary "SGVsbG8="',
      );
    } finally {
      blob.close(true);
    }
  });

  it("encodes bytes 0x80..0xff as themselves, not UTF-8-expanded", () => {
    const blob = Tempfile.new(["blob", "bin"]);
    blob.close();
    RubyFile.binwrite(blob.path()!, Uint8Array.of(0x00, 0x7f, 0x80, 0xc3, 0xff));
    try {
      expect(new (RenderContext.createSubclass())().binary(blob.path()!)).toBe(
        '!!binary "AH+Aw/8="',
      );
    } finally {
      blob.close(true);
    }
  });
});

describe("FixtureSet.contextClass (trails)", () => {
  it("memoizes per receiver, so a subclass gets its own context class", () => {
    class SubSet extends FixtureSet {}

    expect(FixtureSet.contextClass).toBe(FixtureSet.contextClass);
    expect(SubSet.contextClass).toBe(SubSet.contextClass);
    expect(SubSet.contextClass).not.toBe(FixtureSet.contextClass);
  });
});

describe("FixtureSet::File#raw_rows rescue (trails)", () => {
  function withHelper<T>(raised: Error, block: () => T): T {
    const proto = FixtureSet.contextClass.prototype as Record<string, unknown>;
    proto["raisingHelper"] = function raisingHelper(): never {
      throw raised;
    };
    try {
      return block();
    } finally {
      delete proto["raisingHelper"];
    }
  }

  it("converts a RuntimeError raised while rendering into Fixture::FormatError", () => {
    withHelper(new RuntimeError("boom"), () => {
      tmpYaml(["raising", "yml"], "one:\n  name: <%= raisingHelper() %>\n", (t) => {
        expect(() => File.open(t.path()!, (fh) => [...fh])).toThrow(new FormatError("boom"));
      });
    });
  });

  it("converts the YAML syntax error ConfigurationFile raises", () => {
    tmpYaml(["broken", "yml"], "one:\n\t- [unclosed\n", (t) => {
      expect(() => File.open(t.path()!, (fh) => [...fh])).toThrow(FormatError);
      expect(() => File.open(t.path()!, (fh) => [...fh])).toThrow(/YAML syntax error/);
    });
  });

  it("lets a ConfigurationFile::FormatError through unchanged", () => {
    const raised = new ConfigurationFile.FormatError("not a RuntimeError");
    withHelper(raised, () => {
      tmpYaml(["raising", "yml"], "one:\n  name: <%= raisingHelper() %>\n", (t) => {
        expect(() => File.open(t.path()!, (fh) => [...fh])).toThrow(raised);
      });
    });
  });
});
