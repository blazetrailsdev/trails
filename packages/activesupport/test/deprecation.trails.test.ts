import { excBacktraceLocations } from "@blazetrails/ruby-compat/backtrace-location";
import { beforeEach, describe, it, expect, vi } from "vitest";
import { stderr } from "@blazetrails/ruby-compat/process-adapter";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Deprecation, DeprecationException, callerLocations } from "../lib/deprecation.js";
import type { CallerLocation } from "../lib/deprecation.js";
import { deprecator } from "../lib/deprecator.js";

describe("Deprecation#allow (trails)", () => {
  it("scopes the allow-list to one logical task", async () => {
    const dep = new Deprecation("2.0", "Test");
    dep.behavior = [];
    dep.disallowedWarnings = ":all";

    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });

    const inside = new Thread(() =>
      dep.allow(":all", {}, async () => {
        await held;
        dep.warn("allowed inside the block");
      }),
    ).value();

    expect(() => dep.warn("disallowed outside the block")).toThrow(DeprecationException);

    release();
    await inside;
  });
});

describe("DeprecationTest", () => {
  let dep: Deprecation;

  beforeEach(() => {
    dep = new Deprecation();
  });

  it(":stderr behavior writes to stderr", () => {
    dep.behavior = "stderr";
    const spy = vi.spyOn(stderr, "write").mockImplementation(() => true);
    dep.warn("fubar");
    expect(spy).toHaveBeenCalledWith(expect.stringContaining("fubar"));
    spy.mockRestore();
  });

  it("silenced=true suppresses all warnings", () => {
    dep.silenced = true;
    const spy = vi.spyOn(stderr, "write").mockImplementation(() => true);
    dep.warn("should be silent");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("deprecateMethod wraps method with warning", () => {
    const spy = vi.spyOn(stderr, "write").mockImplementation(() => true);
    const obj = { greet: () => "hello" };
    dep.behavior = "stderr";
    dep.deprecateMethods(obj, { greet: "greet is deprecated" });
    const result = obj.greet();
    expect(result).toBe("hello");
    expect(spy).toHaveBeenCalledWith(expect.stringContaining("greet is deprecated"));
    spy.mockRestore();
  });

  it("behavior as function callback", () => {
    const messages: string[] = [];
    dep.behavior = (msg: unknown) => {
      messages.push(String(msg));
    };
    dep.warn("fubar");
    expect(messages.some((m) => m.includes("fubar"))).toBe(true);
  });

  it("behavior as array of behaviors", () => {
    const spy = vi.spyOn(stderr, "write").mockImplementation(() => true);
    dep.behavior = ["stderr", "silence"];
    dep.warn("multi");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("warn with no message produces default message", () => {
    const spy = vi.spyOn(stderr, "write").mockImplementation(() => true);
    dep.warn();
    expect(spy).toHaveBeenCalledWith(expect.stringContaining("DEPRECATION WARNING"));
    spy.mockRestore();
  });

  it("deprecator singleton is a Deprecation instance", () => {
    expect(deprecator()).toBeInstanceOf(Deprecation);
  });

  it("gem option stored on instance", () => {
    const d = new Deprecation("8.1", "MyGem");
    expect(d.gemName).toBe("MyGem");
  });

  it("horizon option stored on instance", () => {
    const d = new Deprecation("3.0");
    expect(d.deprecationHorizon).toBe("3.0");
  });

  it("silenced option in constructor", () => {
    const d = new Deprecation();
    d.silenced = true;
    expect(d.silenced).toBe(true);
  });
});

describe("callerLocations (trails)", () => {
  it("leaves absolutePath nil for an eval-compiled frame, as Ruby's absolute_path is", () => {
    const generated = (0, eval)(
      `(callerLocations) => function generated() { return callerLocations(0, 1); }
//# sourceURL=/path/to/template.html.tse`,
    )(callerLocations) as () => CallerLocation[];
    const [frame] = generated();
    expect(frame.path).toEqual("/path/to/template.html.tse");
    expect(frame.absolutePath).toBeUndefined();
    expect(callerLocations(0, 1)[0].absolutePath).toEqual(new URL(import.meta.url).pathname);
  });
});

describe("Deprecation backtraces (trails)", () => {
  it("a deprecation raised under :raise reads its locations back", () => {
    const dep = new Deprecation("2.0", "Test");
    dep.behavior = "raise";
    const callstack = callerLocations();

    let raised: Error | undefined;
    try {
      dep.behavior[0]("Revise this deprecated stuff now!", callstack, dep);
    } catch (e) {
      raised = e as Error;
    }

    const locations = excBacktraceLocations(raised!)!;
    expect(locations).toHaveLength(callstack.length);
    expect(locations.map((l) => [l.path, l.lineno])).toEqual(
      callstack.map((l) => [l.path, l.lineno]),
    );
  });

  it("an anonymous frame takes the file:line arm of the caller message", () => {
    const [frame] = [0].map(() => callerLocations(0, 1))[0];
    expect(frame.label).toBeNull();
    expect(new Deprecation("2.0", "Test").deprecationCallerMessage([frame])).toBe(
      `(called from ${frame.path}:${frame.lineno})`,
    );
  });
});
