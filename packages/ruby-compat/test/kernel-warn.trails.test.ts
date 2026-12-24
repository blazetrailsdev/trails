import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { prepend, rbCallSuper } from "../lib/include.js";
import { Warning, rbWarningSAref, rbWarningSAset, warn } from "../lib/kernel-warn.js";
import { stderr } from "../lib/process-adapter.js";

describe("Kernel#warn", () => {
  afterEach(() => vi.restoreAllMocks());

  it("writes nothing for a disabled category and raises for an unknown one", () => {
    const write = vi.spyOn(stderr, "write").mockImplementation(() => true);
    warn("old", { category: ":deprecated" });
    expect(write).not.toHaveBeenCalled();
    warn("new", { category: ":experimental" });
    expect(write).toHaveBeenCalledWith("new\n");
    expect(() => warn("x", { category: ":nope" })).toThrow("unknown category: nope");
  });

  it("prefixes the caller's location for uplevel and raises for a negative level", () => {
    const write = vi.spyOn(stderr, "write").mockImplementation(() => true);
    warn("here", { uplevel: 0 });
    expect(write).toHaveBeenCalledWith(
      expect.stringMatching(/kernel-warn\.trails\.test\.ts:\d+: warning: here\n$/),
    );
    const lineOf = (stack: string): number =>
      Number(/:(\d+):\d+\)?$/.exec(stack.split("\n")[1])![1]);
    const caller = (): void => warn("up", { uplevel: 1 });
    const callSite = [caller(), lineOf(new Error().stack!)][1];
    const written = write.mock.lastCall![0];
    expect(written).toBe(
      `${/^(.*):\d+: warning: up\n$/.exec(written)![1]}:${callSite}: warning: up\n`,
    );
    warn("far", { uplevel: 1000 });
    expect(write).toHaveBeenLastCalledWith("warning: far\n");
    expect(() => warn("x", { uplevel: -1 })).toThrow("negative level (-1)");
  });
});

describe("Warning.warn", () => {
  it("is what Kernel#warn calls, so a prepended module can filter a warning", () => {
    const write = vi.spyOn(stderr, "write").mockImplementation(() => true);
    onTestFinished(() => write.mockRestore());
    const Filter = {
      warn(this: object, msg: string, options?: object): unknown {
        if (msg.startsWith("drop")) return null;
        return rbCallSuper(this, Filter.warn, msg, options);
      },
    };
    prepend({ prototype: Warning }, Filter);
    warn("drop this");
    warn("keep this", { category: ":experimental" });
    warn("disabled", { category: ":deprecated" });
    expect(write.mock.calls).toEqual([["keep this\n"]]);
  });
});

describe("Warning.[]=", () => {
  afterEach(() => rbWarningSAset(":deprecated", false));

  it("enables a category so warn writes it, and answers the flag", () => {
    const write = vi.spyOn(stderr, "write").mockImplementation(() => true);
    expect(rbWarningSAref(":deprecated")).toBe(false);
    expect(rbWarningSAset(":deprecated", true)).toBe(true);
    expect(rbWarningSAref(":deprecated")).toBe(true);
    warn("old", { category: ":deprecated" });
    expect(write).toHaveBeenCalledWith("old\n");
    expect(() => rbWarningSAset(":nope", true)).toThrow("unknown category: nope");
    expect(() => rbWarningSAref(":toString")).toThrow("unknown category: toString");
  });
});
