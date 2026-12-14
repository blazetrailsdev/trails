import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import * as yaml from "yaml";
import type * as PsychAdapterModule from "../lib/psych-adapter.js";
import type { Psych as PsychModule } from "../lib/psych.js";
import type { rbInspect as rbInspectFn } from "../lib/object.js";
import type { LoadError as LoadErrorClass } from "../lib/load-error.js";

const nodeProcess = (
  globalThis as unknown as { process: { getBuiltinModule(id: string): unknown } }
).process;

describe("psych-adapter backend resolution", () => {
  let adapter: typeof PsychAdapterModule;
  let Psych: typeof PsychModule;
  let rbInspect: typeof rbInspectFn;
  let LoadError: typeof LoadErrorClass;

  beforeEach(async () => {
    vi.resetModules();
    adapter = await import("../lib/psych-adapter.js");
    ({ Psych } = await import("../lib/psych.js"));
    ({ rbInspect } = await import("../lib/object.js"));
    ({ LoadError } = await import("../lib/load-error.js"));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("raises LoadError at the call when no backend resolves", () => {
    vi.spyOn(nodeProcess, "getBuiltinModule").mockImplementation(() => {
      throw new Error("no module");
    });
    const call = () => Psych.unsafeLoad("a: 1");
    expect(call).toThrow(LoadError);
    expect(call).toThrow("cannot load such file -- yaml");
  });

  it("raises LoadError for a configured adapter that is not registered", () => {
    adapter.psychAdapterConfig.adapter = "libyaml";
    expect(() => Psych.unsafeLoad("a: 1")).toThrow("cannot load such file -- libyaml");
  });

  it("parses through psych-yaml's adapter without createRequire", async () => {
    vi.spyOn(nodeProcess, "getBuiltinModule").mockImplementation(() => {
      throw new Error("no module");
    });
    await import("../lib/psych-yaml.js");
    expect(rbInspect(Psych.unsafeLoad("a: 1"))).toBe('{"a"=>1}');
  });

  it("dispatches to a registered adapter", () => {
    const parseAllDocuments = vi.fn((src: string) => yaml.parseAllDocuments(src));
    adapter.registerPsychAdapter("fake", { ...yaml, parseAllDocuments });
    adapter.psychAdapterConfig.adapter = "fake";
    expect(Psych.unsafeLoad("x")).toBe("x");
    expect(parseAllDocuments).toHaveBeenCalledOnce();
  });

  it("resolves the yaml backend at the call, not at import", () => {
    adapter.psychAdapterConfig.adapter = "late";
    expect(() => adapter.yaml()).toThrow("cannot load such file -- late");
    const backend = { parseAllDocuments: () => [] };
    adapter.registerPsychAdapter("late", backend);
    expect(adapter.yaml()).toBe(backend);
  });

  it("loads yaml synchronously under Node", () => {
    expect(rbInspect(Psych.unsafeLoad("a: 1"))).toBe('{"a"=>1}');
  });
});
