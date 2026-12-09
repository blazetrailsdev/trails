import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import type * as PsychAdapterModule from "../lib/psych-adapter.js";
import type { LoadError as LoadErrorClass } from "../lib/load-error.js";

const nodeProcess = (
  globalThis as unknown as { process: { getBuiltinModule(id: string): unknown } }
).process;

describe("psych-adapter backend resolution", () => {
  let adapter: typeof PsychAdapterModule;
  let LoadError: typeof LoadErrorClass;

  beforeEach(async () => {
    vi.resetModules();
    adapter = await import("../lib/psych-adapter.js");
    ({ LoadError } = await import("../lib/load-error.js"));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("raises LoadError at the call when no backend resolves", () => {
    vi.spyOn(nodeProcess, "getBuiltinModule").mockImplementation(() => {
      throw new Error("no module");
    });
    const call = () => adapter.parse("a: 1");
    expect(call).toThrow(LoadError);
    expect(call).toThrow("cannot load such file -- yaml");
  });

  it("raises LoadError for a configured adapter that is not registered", () => {
    adapter.psychAdapterConfig.adapter = "libyaml";
    expect(() => adapter.stringify(1)).toThrow("cannot load such file -- libyaml");
  });

  it("parses through psych-yaml's adapter without createRequire", async () => {
    vi.spyOn(nodeProcess, "getBuiltinModule").mockImplementation(() => {
      throw new Error("no module");
    });
    await import("../lib/psych-yaml.js");
    expect(adapter.parse("a: 1")).toEqual({ a: 1 });
  });

  it("dispatches to a registered adapter", () => {
    adapter.registerPsychAdapter("fake", {
      parse: (src) => ({ parsed: src }),
      stringify: (value) => `dumped ${String(value)}`,
    });
    adapter.psychAdapterConfig.adapter = "fake";
    expect(adapter.parse("x")).toEqual({ parsed: "x" });
    expect(adapter.stringify(1)).toBe("dumped 1");
  });

  it("resolves the yaml backend at the call, not at import", () => {
    adapter.psychAdapterConfig.adapter = "late";
    expect(() => adapter.yaml()).toThrow("cannot load such file -- late");
    const backend = { parse: (src: string) => ({ late: src }), stringify: () => "" };
    adapter.registerPsychAdapter("late", backend);
    expect(adapter.yaml()).toBe(backend);
  });

  it("loads yaml synchronously under Node", () => {
    expect(adapter.parse("a: 1")).toEqual({ a: 1 });
  });
});

describe("parse's merge keys, as Psych's revive_hash", () => {
  it("merges a mapping, a sequence in reverse, and keeps any other value under <<", async () => {
    const { parse } = await import("../lib/psych-adapter.js");
    expect(parse("x:\n  <<: foo\n")).toEqual({ x: { "<<": "foo" } });
    expect(parse("x:\n  <<: [1]\n")).toEqual({ x: { "<<": [1] } });
    expect(parse("x:\n  <<:\n")).toEqual({ x: { "<<": null } });
    expect(parse("a: 1\n<<: {a: 2}\n")).toEqual({ a: 2 });
    expect(parse("'<<': {a: 2}\n")).toEqual({ a: 2 });
    expect(parse("d: &d {a: 1, b: 2}\ne:\n  <<: *d\n  b: 3\n")).toEqual({
      d: { a: 1, b: 2 },
      e: { a: 1, b: 3 },
    });
    expect(parse("s: [&a {x: 1}, &b {x: 2, y: 3}]\nt:\n  <<: [*a, *b]\n")).toMatchObject({
      t: { x: 1, y: 3 },
    });
  });

  it("keeps a __proto__ key as an ordinary key, merged or not", async () => {
    const { parse } = await import("../lib/psych-adapter.js");
    const plain = parse("__proto__: {a: 1}\nb: 2\n") as Record<string, unknown>;
    expect(Object.keys(plain)).toEqual(["__proto__", "b"]);
    expect(Object.getPrototypeOf(plain)).toBe(Object.prototype);
    const merged = parse("d: &d {__proto__: 1}\ne:\n  <<: *d\n") as { e: object };
    expect(Object.keys(merged.e)).toEqual(["__proto__"]);
  });
});
