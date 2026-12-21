import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, describe, expect, it } from "vitest";

import { Dotenv } from "../lib/dotenv.js";

describe("Dotenv::Diff with ENV defaults", () => {
  afterEach(() => setEnv("DOTENV_DIFF_TRAILS", undefined));

  it("records ENV after the block as the final state", () => {
    const diff = new Dotenv.Diff({}, () => setEnv("DOTENV_DIFF_TRAILS", "1"));
    setEnv("DOTENV_DIFF_TRAILS", "2");
    expect(diff.added).toEqual({ DOTENV_DIFF_TRAILS: "1" });
    expect(Object.isFrozen(diff.b)).toBe(true);
  });

  it("snapshots ENV even when the block raises", () => {
    let diff: InstanceType<typeof Dotenv.Diff> | undefined;
    expect(
      () =>
        new Dotenv.Diff({}, (d) => {
          diff = d;
          setEnv("DOTENV_DIFF_TRAILS", "1");
          throw new globalThis.Error("boom");
        }),
    ).toThrow("boom");
    setEnv("DOTENV_DIFF_TRAILS", undefined);
    expect(diff!.added).toEqual({ DOTENV_DIFF_TRAILS: "1" });
  });

  it("reads the live ENV without a block", () => {
    const diff = new Dotenv.Diff();
    setEnv("DOTENV_DIFF_TRAILS", "1");
    expect(diff.added).toEqual({ DOTENV_DIFF_TRAILS: "1" });
    expect(diff.isAny()).toBe(true);
  });

  it("keeps an explicitly passed undefined b, as a nil kwarg", () => {
    expect(new Dotenv.Diff({ a: {}, b: undefined }).b).toBeUndefined();
  });
});
