import "./helper.js";
import { describe, expect, it } from "vitest";
import { extend } from "@blazetrails/ruby-compat/include";
import { Threadsafe } from "../lib/options.js";

describe("Dalli::Threadsafe", () => {
  it("locks the pipeline methods and exposes lock! / unlock!", async () => {
    const calls: string[] = [];
    const base = {
      async pipelineResponseSetup() {
        calls.push("setup");
      },
      async pipelineNextResponses() {
        calls.push("next");
        return { a: 1 };
      },
      async pipelineAbort(...args: unknown[]) {
        calls.push(`abort ${args.join(",")}`);
      },
    };
    const obj = Object.create(base) as typeof base & {
      lockBang(): Promise<void> | void;
      unlockBang(): void;
      _lock: { isMonOwned(): boolean };
    };
    extend(obj, Threadsafe);

    await obj.pipelineResponseSetup();
    expect(await obj.pipelineNextResponses()).toEqual({ a: 1 });
    await obj.pipelineAbort("x");
    expect(calls).toEqual(["setup", "next", "abort x"]);

    await obj.lockBang();
    expect(obj._lock.isMonOwned()).toBe(true);
    obj.unlockBang();
    expect(obj._lock.isMonOwned()).toBe(false);
  });
});
