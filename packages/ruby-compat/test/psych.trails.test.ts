import { beforeEach, describe, it, expect, vi } from "vitest";
import type { ArgumentError as ArgumentErrorClass } from "../lib/argument-error.js";
import type { Hash } from "../lib/hash.js";
import type { Psych as PsychModule } from "../lib/psych.js";

describe("Psych with Date, DateTime and Time unseated", () => {
  let Psych: typeof PsychModule;
  let ArgumentError: typeof ArgumentErrorClass;

  // `ClassLoader::CACHE` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/class_loader.rb:58-65`)
  beforeEach(async () => {
    vi.resetModules();
    ({ Psych } = await import("../lib/psych.js"));
    ({ ArgumentError } = await import("../lib/argument-error.js"));
  });

  it("keeps a date-shaped or time-shaped scalar a String", () => {
    expect(Psych.unsafeLoad("--- 2024-01-02")).toBe("2024-01-02");
    expect(Psych.unsafeLoad("--- 2024-01-02 03:04:05 Z")).toBe("2024-01-02 03:04:05 Z");
  });

  it("raises ArgumentError for a !ruby/object:DateTime scalar", () => {
    const load = () => Psych.unsafeLoad("--- !ruby/object:DateTime 2024-01-02 03:04:05 Z");
    expect(load).toThrow(ArgumentError);
    expect(load).toThrow("undefined class/module DateTime");
  });

  it("emits a coder's represent_seq as a sequence", () => {
    class Seq {
      encodeWith(coder: PsychModule.Coder): void {
        coder.representSeq(null, [1, "a"]);
      }
    }
    expect(Psych.dump(new Seq())).toBe("---\n- 1\n- a\n");
  });

  it("emits a coder's scalar, object, style and implicit arms, as ruby -ryaml does", () => {
    class S {
      encodeWith(coder: PsychModule.Coder): void {
        coder.representScalar("!s", "v");
      }
    }
    class O {
      encodeWith(coder: PsychModule.Coder): void {
        coder.representObject(null, [1]);
      }
    }
    class F {
      encodeWith(coder: PsychModule.Coder): void {
        coder.setStyle(2);
        coder.setImplicit(true);
        coder.representMap("!f", { a: 1 });
      }
    }
    class Q {
      encodeWith(coder: PsychModule.Coder): void {
        coder.setStyle(2);
        coder.representSeq(null, [1, 2]);
      }
    }
    expect(Psych.dump(new S())).toBe("--- !s v\n");
    expect(Psych.dump(new O())).toBe("---\n- 1\n");
    expect(Psych.dump(new F())).toBe("--- {a: 1}\n");
    expect(Psych.dump(new Q())).toBe("--- [1, 2]\n");
  });

  it("round-trips plain data", () => {
    const yaml = Psych.dump({ a: [1, "x", null] });
    expect(Object.fromEntries(Psych.unsafeLoad(yaml) as Map<string, unknown>)).toEqual({
      a: [1, "x", null],
    });
  });
});

describe("Psych with a Struct and the safe paths", () => {
  it("dumps a named Struct by its members and revives it", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { Struct } = await import("../lib/struct.js");
    const { constSet } = await import("../lib/include.js");
    const { TopLevel } = await import("../lib/object.js");
    const Point = Struct.new("x", "y");
    constSet(TopLevel, "PsychTrailsPoint", Point);
    const yaml = Psych.dump(new Point(1, "a"));
    expect(yaml).toContain("!ruby/struct:PsychTrailsPoint\nx: 1\ny: a\n");
    const point = Psych.unsafeLoad(yaml) as InstanceType<typeof Point>;
    expect(point).toBeInstanceOf(Point);
    expect(point.equals(new Point(1, "a"))).toBe(true);
  });

  it("revives an untagged-class struct as an anonymous Struct", async () => {
    const { Psych } = await import("../lib/psych.js");
    const s = Psych.unsafeLoad("--- !ruby/struct\nx: 1\n") as { x: unknown; members(): string[] };
    expect(s.members()).toEqual(["x"]);
    expect(s.x).toBe(1);
  });

  it("safe_dump refuses a class that is not permitted and safe_load a tag that is not", async () => {
    const { Psych } = await import("../lib/psych.js");
    class Widget {}
    expect(() => Psych.safeDump(new Widget())).toThrow(Psych.DisallowedClass);
    expect(Psych.safeDump({ a: [1, "x"] }, { aliases: true })).toBe("---\na:\n- 1\n- x\n");
    expect(() => Psych.safeLoad("--- !ruby/object:Widget {}\n")).toThrow(Psych.DisallowedClass);
    expect(Object.fromEntries(Psych.safeLoad("--- {a: 1}\n") as Map<string, unknown>)).toEqual({
      a: 1,
    });
  });

  it("answers the fallback for an empty document", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.parse("")).toBe(false);
    expect(Psych.unsafeLoad("")).toBe(false);
    expect(Psych.safeLoad("")).toBeNull();
  });
});

describe("Psych.unsafe_load on a source held as its bytes", () => {
  it("decodes UTF-8 and raises SyntaxError for malformed bytes", async () => {
    const { Psych } = await import("../lib/psych.js");
    const loaded = Psych.unsafeLoad(new TextEncoder().encode("a: é\n")) as Map<string, string>;
    expect([...loaded]).toEqual([["a", "é"]]);
    const malformed = () => Psych.unsafeLoad(Uint8Array.from([0x61, 0x3a, 0x20, 0xff]));
    expect(malformed).toThrow(Psych.SyntaxError);
    expect(malformed).toThrow("(<unknown>): invalid leading UTF-8 octet at line 1 column 1");
    const failure = (...bytes: number[]) => {
      try {
        Psych.unsafeLoad(Uint8Array.from([...new TextEncoder().encode("a: é"), ...bytes]));
      } catch (error) {
        return [
          (error as InstanceType<typeof Psych.SyntaxError>).problem,
          (error as InstanceType<typeof Psych.SyntaxError>).offset,
        ];
      }
    };
    expect(failure(0xff)).toEqual(["invalid leading UTF-8 octet", 5]);
    expect(failure(0xe9, 0x78, 0x0a)).toEqual(["invalid trailing UTF-8 octet", 6]);
    expect(failure(0xc3)).toEqual(["incomplete UTF-8 octet sequence", 5]);
    expect(failure(0xc0, 0x80)).toEqual(["invalid length of a UTF-8 sequence", 5]);
    expect(failure(0xed, 0xa0, 0x80)).toEqual(["invalid Unicode character", 5]);
    expect(failure(0xf4, 0x90, 0x80, 0x80)).toEqual(["invalid Unicode character", 5]);
    expect(() => Psych.unsafeLoad("a: [b\n")).toThrow(Psych.SyntaxError);
  });
});

describe("Psych.unsafe_load on a quoted scalar", () => {
  it("continues it on a line indented less than its parent", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { rbInspect } = await import("../lib/object.js");
    expect(
      rbInspect(
        Psych.unsafeLoad(`a:\n  b: "x\n y\n\nz"\n  c: ["q\nr"]\n  d: '\n    \n w'\ne: f\n`),
      ),
    ).toBe('{"a"=>{"b"=>"x y\\nz", "c"=>["q r"], "d"=>"\\nw"}, "e"=>"f"}');
  });

  it("raises SyntaxError for a document marker or the end of the stream inside it", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(() => Psych.unsafeLoad('a: "x\n--- y"\n')).toThrow(Psych.SyntaxError);
    expect(() => Psych.unsafeLoad('a: "x\n')).toThrow(Psych.SyntaxError);
  });
});

describe("Psych.load and Psych.safe_load", () => {
  it("permits Symbol under load but not under safe_load", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.load("--- :foo\n")).toBe(Symbol.for("foo"));
    expect(() => Psych.safeLoad("--- :foo\n")).toThrow(Psych.DisallowedClass);
    expect(
      Psych.safeLoad("--- :foo\n", {
        permittedSymbols: [Symbol.for("foo")],
        permittedClasses: ["Symbol"],
      }),
    ).toBe(Symbol.for("foo"));
  });

  it("raises on the first alias unless aliases is true", async () => {
    const { Psych } = await import("../lib/psych.js");
    const yaml = "a: &x 1\nb: *x\n";
    expect(() => Psych.load(yaml)).toThrow(Psych.AliasesNotEnabled);
    expect(Object.fromEntries(Psych.load(yaml, { aliases: true }) as Map<string, unknown>)).toEqual(
      { a: 1, b: 1 },
    );
  });

  it("answers fallback only for an empty document", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.load("", { fallback: {} })).toEqual({});
    expect(Psych.load("", { fallback: null })).toBeNull();
    expect(Psych.load("--- 1\n", { fallback: {} })).toBe(1);
  });

  it("honours symbolize_names and freeze", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect([
      ...(Psych.load("foo: bar\n", { symbolizeNames: true }) as Map<unknown, unknown>),
    ]).toEqual([[Symbol.for("foo"), "bar"]]);
    const frozen = Psych.load("a: [1]\n", { freeze: true }) as Hash<string, unknown[]>;
    expect(frozen.isFrozen()).toBe(true);
    expect(Object.isFrozen(frozen.get("a"))).toBe(true);
  });
});

const nodeProcess = (
  globalThis as unknown as { process: { getBuiltinModule(id: string): unknown } }
).process;

describe("Psych load_tags, dump_tags and domain_types", () => {
  it("are reachable and writable with no backend registered", async () => {
    vi.resetModules();
    vi.spyOn(nodeProcess, "getBuiltinModule").mockImplementation(() => {
      throw new Error("no module");
    });
    try {
      const { Psych } = await import("../lib/psych.js");
      Psych.loadTags["!x"] = "X";
      Psych.loadTags = {};
      Psych.dumpTags = new Map();
      Psych.domainTypes = Object.create(null);
      Psych.addBuiltinType("x", (_tag, value) => value);
      expect(Object.keys(Psych.domainTypes)).toEqual(["tag:yaml.org,2002:x"]);
      expect(Psych.dump(1)).toBe("--- 1\n");
    } finally {
      vi.restoreAllMocks();
      vi.resetModules();
    }
  });

  it("revives a load-tagged mapping and dumps under a dump tag", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { constSet } = await import("../lib/include.js");
    const { TopLevel } = await import("../lib/object.js");
    class PsychTrailsTagged {}
    constSet(TopLevel, "PsychTrailsTagged", PsychTrailsTagged);
    Psych.loadTags["!tagged"] = "PsychTrailsTagged";
    Psych.dumpTags.set(PsychTrailsTagged, "!tagged");
    try {
      expect(Psych.unsafeLoad("--- !tagged\na: 1\n")).toBeInstanceOf(PsychTrailsTagged);
      expect(Psych.dump(new PsychTrailsTagged())).toBe("--- !tagged {}\n");
    } finally {
      delete Psych.loadTags["!tagged"];
      Psych.dumpTags.delete(PsychTrailsTagged);
    }
  });

  it("calls an add_builtin_type block with the key and the loaded value", async () => {
    const { Psych } = await import("../lib/psych.js");
    Psych.addBuiltinType("point", (tag, value) => ({ tag, value }));
    try {
      expect(Psych.unsafeLoad("--- !!point [1, 2]\n")).toEqual({
        tag: "tag:yaml.org,2002:point",
        value: [1, 2],
      });
    } finally {
      delete Psych.domainTypes["tag:yaml.org,2002:point"];
    }
  });
});

describe("Psych.dump of a tagged root", () => {
  it("puts the root tag on the document-start line", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { constSet } = await import("../lib/include.js");
    const { TopLevel } = await import("../lib/object.js");
    class PsychTrailsRoot {
      a = 1;
    }
    constSet(TopLevel, "PsychTrailsRoot", PsychTrailsRoot);
    expect(Psych.dump(new PsychTrailsRoot())).toBe("--- !ruby/object:PsychTrailsRoot\na: 1\n");
  });
});

describe("ToRuby sequences and keys", () => {
  it("revives !omap as a Psych::Omap and !ruby/array:Klass as that class", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { Omap } = await import("../lib/psych/omap.js");
    const { constSet } = await import("../lib/include.js");
    const { TopLevel } = await import("../lib/object.js");
    const omap = Psych.unsafeLoad("--- !omap\n- a: 1\n- b: 2\n") as InstanceType<typeof Omap>;
    expect(omap).toBeInstanceOf(Omap);
    expect([...omap.entries()]).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
    class PsychTrailsList extends Array {}
    constSet(TopLevel, "PsychTrailsList", PsychTrailsList);
    const list = Psych.unsafeLoad("--- !ruby/array:PsychTrailsList\n- 1\n- 2\n");
    expect(list).toBeInstanceOf(PsychTrailsList);
    expect([...(list as number[])]).toEqual([1, 2]);
  });

  it('keeps an Integer key an Integer, as ruby -ryaml loads 1: a as {1=>"a"}', async () => {
    const { Psych } = await import("../lib/psych.js");
    expect([...(Psych.unsafeLoad("1: a\n") as Map<unknown, unknown>)]).toEqual([[1, "a"]]);
  });

  it("stores a << value that is not a Hash under <<, as ruby -ryaml does", async () => {
    const { Psych } = await import("../lib/psych.js");
    const aliased = Psych.unsafeLoad("a: &a 1\nb:\n  <<: *a\n  c: 2\n") as Map<string, unknown>;
    expect([...(aliased.get("b") as Map<unknown, unknown>)]).toEqual([
      ["<<", 1],
      ["c", 2],
    ]);
    const sequence = Psych.unsafeLoad("a: &a {x: 1}\nb:\n  <<: [*a, 3]\n") as Map<string, unknown>;
    const merged = sequence.get("b") as Map<unknown, unknown>;
    expect([...merged.keys()]).toEqual(["<<"]);
    expect(merged.get("<<")).toEqual([sequence.get("a"), 3]);
  });

  it("merges a mapping at the << key's position and a sequence in reverse", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { rbInspect } = await import("../lib/object.js");
    const load = (source: string) => rbInspect(Psych.unsafeLoad(source));
    expect(load("x:\n  <<: foo\n")).toBe('{"x"=>{"<<"=>"foo"}}');
    expect(load("x:\n  <<:\n")).toBe('{"x"=>{"<<"=>nil}}');
    expect(load("a: 1\n<<: {a: 2}\n")).toBe('{"a"=>2}');
    expect(load("'<<': {a: 2}\n")).toBe('{"a"=>2}');
    expect(load("d: &d {a: 1, b: 2}\ne:\n  <<: *d\n  b: 3\n")).toBe(
      '{"d"=>{"a"=>1, "b"=>2}, "e"=>{"a"=>1, "b"=>3}}',
    );
    expect(load("s: [&a {x: 1}, &b {x: 2, y: 3}]\nt:\n  <<: [*a, *b]\n")).toBe(
      '{"s"=>[{"x"=>1}, {"x"=>2, "y"=>3}], "t"=>{"x"=>1, "y"=>3}}',
    );
  });

  it("symbolizes only String keys", async () => {
    const { Psych } = await import("../lib/psych.js");
    const hash = Psych.load("1: a\nb: c\n", { symbolizeNames: true }) as Map<unknown, unknown>;
    expect([...hash]).toEqual([
      [1, "a"],
      [Symbol.for("b"), "c"],
    ]);
  });

  it("revives a self-aliased mapping with a non-String key as one Hash", async () => {
    const { Psych } = await import("../lib/psych.js");
    const hash = Psych.unsafeLoad("&a\nx: *a\n1: y\n") as Map<unknown, unknown>;
    expect(hash.get("x")).toBe(hash);
    expect(hash.get(1)).toBe("y");
  });

  it("hands a load-tagged scalar's value to init_with through Coder#scalar", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { constSet } = await import("../lib/include.js");
    const { TopLevel } = await import("../lib/object.js");
    class PsychTrailsScalar {
      value: unknown;
      initWith(coder: InstanceType<typeof Psych.Coder>) {
        this.value = coder.scalar();
      }
    }
    constSet(TopLevel, "PsychTrailsScalar", PsychTrailsScalar);
    Psych.loadTags["!scalarish"] = "PsychTrailsScalar";
    try {
      expect((Psych.unsafeLoad("--- !scalarish hello\n") as PsychTrailsScalar).value).toBe("hello");
    } finally {
      delete Psych.loadTags["!scalarish"];
    }
  });
});

describe("Psych.dump options", () => {
  it("passes indentation and line_width to the emitter", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.dump({ a: { b: 1 } }, { indentation: 4 })).toBe("---\na:\n    b: 1\n");
    expect(Psych.dump({ a: { b: 1 } })).toBe("---\na:\n  b: 1\n");
    expect(Psych.Omap).toBeDefined();
  });
});

describe("Psych.dump canonical", () => {
  it("writes the canonical form as libyaml does", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.dump({ a: 1 }, { canonical: true })).toBe('---\n{\n  ? "a"\n  : ! "1",\n}\n');
    expect(Psych.dump({ a: 1 }, { canonical: false })).toBe("---\na: 1\n");
  });
});

describe("Psych.dump document marker and io", () => {
  it("writes a scalar root on the --- line as libyaml does", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.dump("str")).toBe("--- str\n");
    expect(Psych.dump("")).toBe("--- ''\n");
    expect(Psych.dump(null)).toBe("---\n");
    expect(Psych.dump(1.5)).toBe("--- 1.5\n");
    expect(Psych.dump("true")).toBe("--- 'true'\n");
    expect(Psych.dump("x".repeat(100))).toBe(`--- ${"x".repeat(100)}\n`);
    expect(Psych.dump("a\nb")).toBe("--- |-\n  a\n  b\n");
    expect(Psych.dump(["ok"])).toBe("---\n- ok\n");
  });

  it("writes to an io and answers it", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { StringIO } = await import("../lib/string-io.js");
    const io = new StringIO();
    expect(Psych.dump(["ok"], io)).toBe(io);
    expect(Psych.safeDump("str", io, {})).toBe(io);
    expect(io.string()).toBe("---\n- ok\n--- str\n");
  });
});

describe("Psych.safe_dump", () => {
  it("permits the default classes and refuses an alias unless aliases is true", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.safeDump({ a: [1, 1.5, "x", true, null] })).toBe(
      "---\na:\n- 1\n- 1.5\n- x\n- true\n-\n",
    );
    const shared = ["x"];
    expect(() => Psych.safeDump([shared, shared])).toThrow(Psych.BadAlias);
    expect(Psych.safeDump([shared, shared], { aliases: true })).toContain("*");
  });
});

describe("Psych::Omap", () => {
  it("dumps as !!omap pairs and revives both !omap shapes", async () => {
    const { Psych } = await import("../lib/psych.js");
    const o = new Psych.Omap<string, number>();
    o.set("a", 1);
    o.set("b", 2);
    expect(Psych.dump(o)).toBe("--- !!omap\n- a: 1\n- b: 2\n");
    const back = Psych.unsafeLoad(Psych.dump(o));
    expect(back).toBeInstanceOf(Psych.Omap);
    expect([...(back as Map<string, number>)]).toEqual([...o]);
    const mapped = Psych.unsafeLoad("--- !omap\na: 1\nb: 2\n");
    expect(mapped).toBeInstanceOf(Psych.Omap);
    expect([...(mapped as Map<string, number>)]).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
  });
});

describe("Object#to_yaml", () => {
  it("dumps with the options it is given", async () => {
    const { toYaml } = await import("../lib/psych/core-ext.js");
    expect(toYaml({ a: { b: 1 } }, { indentation: 4 })).toBe("---\na:\n    b: 1\n");
    expect(toYaml("str")).toBe("--- str\n");
  });
});

describe("Psych.load_file and Psych.unsafe_load_file", () => {
  it("read the file, strip a BOM and answer each fallback for an empty file", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { File } = await import("../lib/file.js");
    const { Dir } = await import("../lib/dir.js");
    await Dir.mktmpdir("psych", null, {}, async (dir: string) => {
      const yamlPath = File.join(dir, "a.yml");
      const emptyPath = File.join(dir, "empty.yml");
      File.write(yamlPath, "\uFEFFa: 1\n");
      File.write(emptyPath, "");
      expect([...(Psych.loadFile(yamlPath) as Map<unknown, unknown>)]).toEqual([["a", 1]]);
      expect([
        ...(Psych.unsafeLoadFile(yamlPath, { symbolizeNames: true }) as Map<unknown, unknown>),
      ]).toEqual([[Symbol.for("a"), 1]]);
      expect(Psych.unsafeLoadFile(emptyPath)).toBe(false);
      expect(Psych.loadFile(emptyPath)).toBeNull();
    });
  });
});

describe("Psych::SyntaxError and a Struct subclass", () => {
  it("raises Psych::SyntaxError carrying the file and mark for a malformed document", async () => {
    const { Psych } = await import("../lib/psych.js");
    let error: InstanceType<typeof Psych.SyntaxError> | undefined;
    try {
      Psych.unsafeLoad("a: b\n  c: d\n", { filename: "bad.yml" });
    } catch (e) {
      error = e as InstanceType<typeof Psych.SyntaxError>;
    }
    expect(error).toBeInstanceOf(Psych.SyntaxError);
    expect(error).toBeInstanceOf(Psych.Exception);
    expect(error!.file).toBe("bad.yml");
    expect(error!.message).toMatch(/^\(bad\.yml\): .* at line \d+ column \d+$/);
  });

  it("dumps a class that extends Struct.new under its own name", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { Struct } = await import("../lib/struct.js");
    class PsychTrailsPair extends Struct.new("a") {}
    expect(Psych.dump(new PsychTrailsPair(1))).toBe("--- !ruby/struct:PsychTrailsPair\na: 1\n");
  });
});

describe("Psych.dump string scalar style", () => {
  it("single-quotes a string libyaml cannot write plain, doubling its quotes", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.dump("a: b")).toBe("--- 'a: b'\n");
    expect(Psych.dump("it's: x")).toBe("--- 'it''s: x'\n");
    expect(Psych.dump("x #y")).toBe("--- 'x #y'\n");
    expect(Psych.dump("<<")).toBe("--- !!str '<<'\n");
    expect(Psych.dump("x\n")).toBe("--- 'x\n\n  '\n");
    expect(Psych.dump({ "a: b": 1 })).toBe("---\n'a: b': 1\n");
    expect(Psych.dump("'x")).toBe('--- "\'x"\n');
    expect(Psych.dump(" lead")).toBe('--- " lead"\n');
    expect(Psych.dump("a\tb")).toBe('--- "a\\tb"\n');
    expect(Psych.dump("y")).toBe('--- "y"\n');
  });

  it("folds a single-quoted scalar past 80 columns as libyaml does", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.dump("a b ".repeat(30))).toBe(
      "--- 'a b a b a b a b a b a b a b a b a b a b a b a b a b a b a b a b a b a b a b a\n  b a b a b a b a b a b a b a b a b a b a b '\n",
    );
    expect(Psych.dump(`${"x".repeat(90)} y: z`)).toBe(`--- '${"x".repeat(90)}\n  y: z'\n`);
    expect(Psych.dump(["a b ".repeat(30)])).toBe(
      "---\n- 'a b a b a b a b a b a b a b a b a b a b a b a b a b a b a b a b a b a b a b a b\n  a b a b a b a b a b a b a b a b a b a b '\n",
    );
    expect(Psych.dump({ n: { m: `it's: ${"x y ".repeat(25)}` } })).toBe(
      "---\n\"n\":\n  m: 'it''s: x y x y x y x y x y x y x y x y x y x y x y x y x y x y x y x y x y x\n    y x y x y x y x y x y x y x y '\n",
    );
  });
});

describe("Psych.dump empty root collection and explicit keys", () => {
  it("writes an empty root collection on the document line", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { Hash } = await import("../lib/hash.js");
    expect(Psych.dump(new Hash())).toBe("--- {}\n");
    expect(Psych.dump({})).toBe("--- {}\n");
    expect(Psych.dump([])).toBe("--- []\n");
  });

  it("writes a key longer than 128 bytes or spanning lines as an explicit key", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.dump({ ["a".repeat(129)]: 1 })).toBe(`---\n? ${"a".repeat(129)}\n: 1\n`);
    expect(Psych.dump({ ["a".repeat(128)]: 1 })).toBe(`---\n${"a".repeat(128)}: 1\n`);
    expect(Psych.dump({ ["é".repeat(65)]: 1 })).toBe(`---\n? ${"é".repeat(65)}\n: 1\n`);
    expect(Psych.dump({ ["é".repeat(64)]: 1 })).toBe(`---\n${"é".repeat(64)}: 1\n`);
    expect(Psych.dump({ "a\nb": 1 })).toBe("---\n? |-\n  a\n  b\n: 1\n");
  });

  it("writes scalars as libyaml's emitter does", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.dump(["b c", "\n\n\n"])).toBe("---\n- b c\n- |2+\n\n\n\n...\n");
    expect(Psych.dump("x\u0085y")).toBe('--- "x\\Ny"\n');
    expect(Psych.dump('>\u2028"...')).toBe(`--- '>\u2028  "...'\n`);
    expect(Psych.dump({ k: "a ".repeat(50) }, { lineWidth: 20 })).toBe(
      '---\nk: "a a a a a a a a a\n  a a a a a a a a a a\n  a a a a a a a a a a\n  a a a a a a a a a a\n  a a a a a a a a a a\n  a "\n',
    );
    expect(Psych.dump({ a: { b: "x\ny" } })).toBe("---\na:\n  b: |-\n    x\n    y\n");
    expect(Psych.dump({ a: [1, "b c"], k: {} }, { canonical: true })).toBe(
      '---\n{\n  ? "a"\n  : [\n    ! "1",\n    "b c",\n  ],\n  ? "k"\n  : {},\n}\n',
    );
    expect(Psych.dump("x", { canonical: true })).toBe('---\n"x"\n');
    expect(Psych.dump("a", { header: true })).toBe("%YAML 1.1\n--- a\n");
    expect(Psych.dump("a", { version: "1.1" })).toBe("%YAML 1.1\n--- a\n");
    const { Hash } = await import("../lib/hash.js");
    const emptyKey = new Hash();
    emptyKey.set({}, 1);
    expect(Psych.dump(emptyKey)).toBe("---\n{}: 1\n");
    const list = [1];
    const aliasKey = new Hash();
    aliasKey.set("x", list);
    aliasKey.set(list, 2);
    expect(Psych.dump(aliasKey)).toBe("---\nx: &1\n- 1\n*1 : 2\n");
    const { Emitter } = await import("../lib/psych/emitter.js");
    const { RuntimeError } = await import("../lib/runtime-error.js");
    const out: string[] = [];
    const emitter = new Emitter({ write: (s: string) => out.push(s) });
    emitter.startStream(1).startDocument([1, 1], [], false);
    emitter.scalar("a", null, null, true, false, 1).endDocument(true).endStream();
    expect(out.join("")).toBe("%YAML 1.1\n--- a\n");
    const bad = new Emitter({ write: () => 0 }).startStream(1).startDocument([1, 3], [], false);
    expect(() => bad.scalar("a", null, null, true, false, 1)).toThrow(
      new RuntimeError("incompatible %YAML directive"),
    );
  });
});

describe("Psych.parse stops at the end of the first document", () => {
  it("ignores text after a closed flow or quoted root", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.unsafeLoad("--- [1] foo bar")).toEqual([1]);
    expect(Psych.unsafeLoad('--- "a" x')).toBe("a");
    expect((Psych.parse("--- !ruby/object:X {}\\n") as { root: { tag: string } }).root.tag).toBe(
      "!ruby/object:X",
    );
    expect(Psych.unsafeLoad("--- {a: 1} }")).toEqual(Psych.unsafeLoad("--- {a: 1}"));
    expect(() => Psych.parse("--- {")).toThrow(Psych.SyntaxError);
    expect(() => Psych.parse("--- [1, 2")).toThrow(Psych.SyntaxError);
    expect(() => Psych.parse('--- {"a": "}"')).toThrow(Psych.SyntaxError);
    expect(() => Psych.parse("--- foo: bar: baz")).toThrow(Psych.SyntaxError);
  });
});

describe("YAMLTree through a TreeBuilder", () => {
  // `YAMLTree#push` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/visitors/yaml_tree.rb:102-119`)
  it("starts each document with the :header and :version arms", async () => {
    const { YAMLTree } = await import("../lib/psych/visitors/yaml-tree.js");
    type Document = import("../lib/psych/nodes/document.js").Document;
    const versionOf = (options: object) => {
      const visitor = YAMLTree.create(options);
      visitor.push("a");
      return (visitor.tree.children[0] as Document).version;
    };
    expect(versionOf({})).toEqual([]);
    expect(versionOf({ header: true })).toEqual([1, 1]);
    expect(versionOf({ version: "1.2" })).toEqual([1, 2]);
    expect(versionOf({ version: [1, 0] })).toEqual([1, 0]);
  });

  it("finishes the stream once, when tree is read", async () => {
    const { YAMLTree } = await import("../lib/psych/visitors/yaml-tree.js");
    const visitor = YAMLTree.create();
    visitor.push({ a: [1] });
    expect(visitor.isFinished()).toBe(false);
    expect(visitor.tree).toBe(visitor.tree);
    expect(visitor.isFinished()).toBe(true);
  });

  // `TreeBuilder#set_location` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/tree_builder.rb:120-133`)
  it("stamps the last event_location on each node it builds", async () => {
    const { TreeBuilder } = await import("../lib/psych/tree-builder.js");
    const builder = new TreeBuilder();
    builder.eventLocation(0, 0, 0, 0);
    builder.startStream(1);
    builder.eventLocation(1, 2, 1, 2);
    const doc = builder.startDocument([], [], false);
    builder.eventLocation(1, 4, 1, 7);
    const scalar = builder.scalar("foo", null, null, true, false, 1);
    builder.eventLocation(2, 0, 3, 1);
    builder.endDocument();
    expect([scalar.startLine, scalar.startColumn, scalar.endLine, scalar.endColumn]).toEqual([
      1, 4, 1, 7,
    ]);
    expect([doc.startLine, doc.startColumn, doc.endLine, doc.endColumn]).toEqual([1, 2, 3, 1]);
    expect(doc.implicitEnd).toBe(true);
  });

  // `YAMLTree#accept`'s `@st.key?` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/visitors/yaml_tree.rb:123-130`)
  it("aliases a class dumped twice, as ruby -ryaml does", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { rbCString } = await import("../lib/object.js");
    expect(Psych.dump([rbCString, rbCString])).toBe("---\n- &1 !ruby/class 'String'\n- *1\n");
  });
});

describe("Psych YAMLTree / ToRuby numeric, encoding and exception arms", () => {
  it("round-trips a Rational as a !ruby/object:Rational mapping", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { Rational } = await import("../lib/rational.js");
    const yaml = Psych.dump(new Rational(3, 4));
    expect(yaml).toBe("--- !ruby/object:Rational\ndenominator: 4\nnumerator: 3\n");
    const loaded = Psych.unsafeLoad(yaml) as InstanceType<typeof Rational>;
    expect(loaded).toBeInstanceOf(Rational);
    expect([loaded.numerator, loaded.denominator]).toEqual([3n, 4n]);
  });

  it("round-trips a Rational whose numerator is past 2**53", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { Rational } = await import("../lib/rational.js");
    const r = Psych.unsafeLoad(Psych.dump(new Rational(9007199254740993n, 2n))) as InstanceType<
      typeof Rational
    >;
    expect([r.numerator, r.denominator]).toEqual([9007199254740993n, 2n]);
  });

  it("parses a large hex, binary and octal integer at its radix", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.unsafeLoad("--- 0x20000000000001")).toBe(0x20000000000001n);
    expect(Psych.unsafeLoad("--- -0b100000000000000000000000000000000000000000000000000001")).toBe(
      -(2n ** 53n + 1n),
    );
    expect(Psych.unsafeLoad("--- 0400000000000000001")).toBe(0o400000000000000001n);
  });

  it("round-trips a Complex as a !ruby/object:Complex mapping", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { Complex } = await import("../lib/complex.js");
    const yaml = Psych.dump(new Complex(1, 2));
    expect(yaml).toBe("--- !ruby/object:Complex\nreal: 1\nimage: 2\n");
    const loaded = Psych.unsafeLoad(yaml) as InstanceType<typeof Complex>;
    expect(loaded).toBeInstanceOf(Complex);
    expect([loaded.real, loaded.imag]).toEqual([1, 2]);
  });

  it("round-trips a BigDecimal through its _dump", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { BigDecimal, toD } = await import("../lib/big-decimal.js");
    const yaml = Psych.dump(toD("1.5"));
    expect(yaml).toBe("--- !ruby/object:BigDecimal 18:0.15e1\n");
    const loaded = Psych.unsafeLoad(yaml) as InstanceType<typeof BigDecimal>;
    expect(loaded).toBeInstanceOf(BigDecimal);
    expect(loaded.toString()).toBe("0.15e1");
  });

  it("loads a Complex and a Rational mapping under symbolize_names", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { Complex } = await import("../lib/complex.js");
    const { Rational } = await import("../lib/rational.js");
    const c = Psych.unsafeLoad(Psych.dump(new Complex(1, 2)), {
      symbolizeNames: true,
    }) as InstanceType<typeof Complex>;
    expect([c.real, c.imag]).toEqual([1, 2]);
    const r = Psych.unsafeLoad(Psych.dump(new Rational(3, 4)), {
      symbolizeNames: true,
    }) as InstanceType<typeof Rational>;
    expect([r.numerator, r.denominator]).toEqual([3n, 4n]);
  });

  it("round-trips an Encoding as !ruby/encoding", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { Encoding } = await import("../lib/encoding.js");
    const yaml = Psych.dump(Encoding.UTF_8);
    expect(yaml).toBe("--- !ruby/encoding UTF-8\n");
    expect(Psych.unsafeLoad(yaml)).toBe(Encoding.UTF_8);
  });

  it("round-trips an exception's message as !ruby/exception", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { RuntimeError } = await import("../lib/runtime-error.js");
    const yaml = Psych.dump(new RuntimeError("boom"));
    expect(yaml).toMatch(/^--- !ruby\/exception:RuntimeError\nmessage: boom\nbacktrace:/);
    const loaded = Psych.unsafeLoad(yaml) as Error;
    expect(loaded).toBeInstanceOf(RuntimeError);
    expect(loaded.message).toBe("boom");
  });
});

describe("Psych exception class paths", () => {
  it("answers each exception's Ruby path", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { rbModName } = await import("../lib/object.js");
    for (const name of [
      "Exception",
      "BadAlias",
      "AliasesNotEnabled",
      "AnchorNotDefined",
      "DisallowedClass",
      "SyntaxError",
    ] as const) {
      expect(rbModName(Psych[name])).toBe(`Psych::${name}`);
    }
  });
});

describe("Psych over a Float", () => {
  it.each([
    [new Number(1), "--- 1.0\n"],
    [new Number(-0), "--- -0.0\n"],
    [new Number(NaN), "--- .nan\n"],
    [NaN, "--- .nan\n"],
    [new Number(Infinity), "--- .inf\n"],
    [Infinity, "--- .inf\n"],
    [new Number(-Infinity), "--- -.inf\n"],
    [-Infinity, "--- -.inf\n"],
    [[new Number(1), new Number(1e20)], "---\n- 1.0\n- 1.0e+20\n"],
    [{ x: new Number(2) }, "---\nx: 2.0\n"],
  ])("dumps %s as %j", async (value, yaml) => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.dump(value)).toBe(yaml);
    expect(Psych.safeDump(value)).toBe(yaml);
  });

  it("dumps a Float key", async () => {
    const { Psych } = await import("../lib/psych.js");
    expect(Psych.dump(new Map([[new Number(2), "x"]]))).toBe("---\n2.0: x\n");
  });

  it("loads a dumped whole Float as a Float", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { rbFloatTypeP } = await import("../lib/numeric.js");
    const loaded = Psych.safeLoad(Psych.dump(new Number(1)));
    expect(rbFloatTypeP(loaded)).toBe(true);
    expect(Number(loaded)).toBe(1);
  });
});

describe("Psych and a String that starts with a colon", () => {
  const yamlByValue = (h: typeof Hash): [unknown, string][] => [
    [":)", '--- ":)"\n'],
    ["::Alpha", '--- "::Alpha"\n'],
    [":", '--- ":"\n'],
    [':"a"', "--- ':\"a\"'\n"],
    [Symbol.for("a"), "--- :a\n"],
    [Symbol.for("a b"), "--- :a b\n"],
    [Symbol.for(""), "--- !ruby/symbol\n"],
    [[":a: b", ":5", ":a\nb"], '---\n- ":a: b"\n- ":5"\n- |-\n  :a\n  b\n'],
    [
      new h<unknown, unknown>()
        .set(":x", ":)")
        .set(Symbol.for("y"), Symbol.for("z"))
        .set("k", "::A"),
      '---\n":x": ":)"\n:y: :z\nk: "::A"\n',
    ],
  ];

  it("dumps as MRI does", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { Hash } = await import("../lib/hash.js");
    for (const [value, yaml] of yamlByValue(Hash)) expect(Psych.dump(value)).toBe(yaml);
  });

  it("round-trips through safe_load, which permits no Symbol", async () => {
    const { Psych } = await import("../lib/psych.js");
    for (const value of [":)", "::Alpha", ":memory:"]) {
      expect(Psych.safeLoad(Psych.dump(value))).toBe(value);
      const hash = Psych.safeLoad(Psych.dump({ a: value })) as Hash<string, unknown>;
      expect(hash.get("a")).toBe(value);
    }
    expect(() => Psych.safeLoad(Psych.dump(Symbol.for("a")))).toThrow(
      "Tried to load unspecified class: Symbol",
    );
    expect(Psych.load('--- ":a"')).toBe(":a");
  });

  it("safe_dump raises for a Symbol outside permitted_classes and permitted_symbols", async () => {
    const { Psych } = await import("../lib/psych.js");
    const { rbCSymbol } = await import("../lib/object.js");
    const a = Symbol.for("a");
    expect(() => Psych.safeDump(a)).toThrow("Tried to dump unspecified class: Symbol(:a)");
    expect(Psych.safeDump(a, { permittedSymbols: [a] })).toBe("--- :a\n");
    expect(Psych.safeDump(a, { permittedClasses: [rbCSymbol] })).toBe("--- :a\n");
    expect(Psych.safeDump(":a")).toBe('--- ":a"\n');
  });

  it("symbolize_names spells every key one way", async () => {
    const { Psych } = await import("../lib/psych.js");
    const hash = Psych.load(":a: 1\nb: :c\n':d': ':e'\n", { symbolizeNames: true });
    expect([...(hash as Hash<unknown, unknown>)]).toEqual([
      [Symbol.for("a"), 1],
      [Symbol.for("b"), Symbol.for("c")],
      [Symbol.for(":d"), ":e"],
    ]);
  });
});
