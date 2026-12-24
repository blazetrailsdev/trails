import { afterEach, describe, expect, it } from "vitest";
import "../spec-helper.js";
import { IsolatedExecutionState } from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe("Request", () => {
  afterEach(() => {
    IsolatedExecutionState.delete("paper_trail");
  });

  it("keeps the whodunnit of each of two overlapping blocks", async () => {
    PaperTrail.request().whodunnit = "caller";
    const seen: unknown[] = [];
    const block = (name: string) =>
      PaperTrail.request({ whodunnit: name }, async () => {
        await tick();
        seen.push([name, PaperTrail.request().whodunnit]);
        await tick();
        return PaperTrail.request().whodunnit;
      });

    const blocks = [block("Alice"), block("Bob")];
    expect(PaperTrail.request().whodunnit).toBe("caller");
    expect(await Promise.all(blocks)).toEqual(["Alice", "Bob"]);
    expect(seen).toEqual([
      ["Alice", "Alice"],
      ["Bob", "Bob"],
    ]);
    expect(PaperTrail.request().whodunnit).toBe("caller");
  });

  it("does not let a nested controllerInfo change reach the caller", () => {
    PaperTrail.request().controllerInfo = { nested: { ip: "1" }, list: [1] };
    PaperTrail.request({ whodunnit: "Alice" }, () => {
      const info = PaperTrail.request().controllerInfo as {
        nested: { ip: string };
        list: number[];
      };
      info.nested.ip = "2";
      info.list.push(2);
      expect(PaperTrail.request().controllerInfo).toEqual({ nested: { ip: "2" }, list: [1, 2] });
    });
    expect(PaperTrail.request().controllerInfo).toEqual({ nested: { ip: "1" }, list: [1] });
  });

  it("does not call a callable whodunnit until it is read", () => {
    let calls = 0;
    PaperTrail.request().whodunnit = () => `call ${(calls += 1)}`;
    PaperTrail.request({ enabled: true }, () => {
      expect(calls).toBe(0);
      expect(PaperTrail.request().whodunnit).toBe("call 1");
    });
    expect(calls).toBe(1);
  });

  it("answers a synchronous block's value directly and an async block's promise", async () => {
    expect(PaperTrail.request({ whodunnit: "Alice" }, () => 1)).toBe(1);
    const answer = PaperTrail.request({ whodunnit: "Alice" }, async () => 2);
    expect(answer).toBeInstanceOf(Promise);
    expect(await answer).toBe(2);
  });

  it("empties the store when an option is invalid, as the gem's ensure does", () => {
    PaperTrail.request().whodunnit = "caller";
    expect(() => PaperTrail.request({ invalid: 1 } as never, () => null)).toThrow(
      new PaperTrail.InvalidOption("Invalid option: invalid"),
    );
    expect(PaperTrail.request().whodunnit).toBeNull();
    expect(PaperTrail.request().isEnabled()).toBe(false);
  });

  it("empties the store when no block is given, as the gem's ensure does", () => {
    PaperTrail.request().whodunnit = "caller";
    expect(PaperTrail.request({ whodunnit: "Alice" })).toBeUndefined();
    expect(PaperTrail.request().whodunnit).toBeNull();
    expect(PaperTrail.request().isEnabled()).toBe(false);
  });

  it("restores the caller's store when the block raises", async () => {
    PaperTrail.request().whodunnit = "caller";
    await expect(
      PaperTrail.request({ whodunnit: "Alice" }, async () => {
        await tick();
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(PaperTrail.request().whodunnit).toBe("caller");
  });
});
