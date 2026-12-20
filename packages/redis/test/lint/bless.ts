import { expect, it } from "vitest";
import type { Generic } from "../helper.js";

export function Bless(t: Generic): void {
  it("bless set and get", () =>
    t.targetVersion("8.12", async () => {
      await t.r.set("foo", "bar");

      expect(await t.r.blessGet("foo")).toEqual([]);
      expect(await t.r.blessSet("foo", "NO-EVICT")).toBe(true);
      expect(await t.r.blessSet("foo", "NO-EVICT")).toBe(false);
      expect(await t.r.blessGet("foo")).toEqual(["NO-EVICT"]);
    }));

  it("bless clear", () =>
    t.targetVersion("8.12", async () => {
      await t.r.set("foo", "bar");
      await t.r.blessSet("foo", "NO-EVICT");

      expect(await t.r.blessClear("foo", "NO-EVICT")).toBe(true);
      expect(await t.r.blessClear("foo", "NO-EVICT")).toBe(false);
      expect(await t.r.blessGet("foo")).toEqual([]);
    }));
}
