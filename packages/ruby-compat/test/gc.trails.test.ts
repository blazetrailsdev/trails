import { afterEach, describe, expect, it } from "vitest";
import { GC } from "../lib/gc.js";
import { NotImplementedError } from "../lib/not-implemented-error.js";
import { getProcessAdapter, registerProcessAdapter } from "../lib/process-adapter.js";

describe("GC.start", () => {
  const adapter = getProcessAdapter();
  afterEach(() => registerProcessAdapter(adapter));

  it("collects what nothing refers to before it returns", async () => {
    const ref = (() => new WeakRef({ data: new Array(1000).fill(0) }))();
    await new Promise((resolve) => setTimeout(resolve));
    expect(GC.start()).toBeNull();
    expect(ref.deref()).toBeUndefined();
  });

  it("raises on a host that cannot collect", () => {
    registerProcessAdapter({ ...adapter, gc: undefined });
    expect(() => GC.start()).toThrow(NotImplementedError);
  });
});
