import { describe, it, expect } from "vitest";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { IsolatedExecutionState } from "@blazetrails/activesupport";
import { Base } from "../../lib/index.js";
import { applyTo, isAppliedTo } from "../../lib/no-touching.js";
import { Topic } from "../models/topic.js";
import { Developer } from "../models/developer.js";

describe("NoTouching.klasses", () => {
  it("is the execution state's active_record_no_touching_classes array, pushed and popped by apply_to", async () => {
    await applyTo(Base, async () => {
      expect(IsolatedExecutionState.get("active_record_no_touching_classes")).toEqual([Base]);
      expect(isAppliedTo(Base)).toBe(true);
    });

    expect(IsolatedExecutionState.get("active_record_no_touching_classes") ?? []).toEqual([]);
    expect(isAppliedTo(Base)).toBe(false);
  });

  it("is not shared with another thread", async () => {
    await applyTo(Base, async () => {
      const other = await new Thread(async () => isAppliedTo(Base)).value();

      expect(other).toBe(false);
      expect(isAppliedTo(Base)).toBe(true);
    });
  });

  it("pops when the block raises", async () => {
    await expect(
      applyTo(Base, () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    expect(isAppliedTo(Base)).toBe(false);
  });

  it("sibling async blocks each read their own stack until they settle", async () => {
    const release: (() => void)[] = [];
    const gate = () => new Promise<void>((resolve) => release.push(resolve));
    const seen: unknown[][] = [[], []];

    const first = applyTo(Topic, async () => {
      await gate();
      seen[0].push(isAppliedTo(Topic), isAppliedTo(Developer));
    });
    const second = applyTo(Developer, async () => {
      seen[1].push(isAppliedTo(Developer));
      await gate();
      seen[1].push(isAppliedTo(Topic), isAppliedTo(Developer));
    });

    release[0]();
    await first;
    release[1]();
    await Promise.all([first, second]);

    expect(seen).toEqual([
      [true, false],
      [true, false, true],
    ]);
    expect(isAppliedTo(Topic)).toBe(false);
    expect(isAppliedTo(Developer)).toBe(false);
  });
});
