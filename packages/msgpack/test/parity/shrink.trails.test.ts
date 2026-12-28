import { describe, expect, it } from "vitest";
import { shrink } from "../../parity/shrink.js";
import { float, int, some, str, type Spec } from "../../parity/value-spec.js";

const NESTED: Spec = {
  t: "array",
  v: [
    str("before"),
    {
      t: "map",
      v: [
        [str("a"), float("1.5")],
        [str("key"), { t: "array", v: [{ t: "bool", v: "true" }, int(70000), str("abcdef")] }],
      ],
    },
    { t: "set", v: [int(5), int(6)] },
  ],
};

const largeInt = (spec: Spec): boolean => some(spec, (s) => s.t === "int" && Number(s.v) >= 65536);

describe("parity shrink", () => {
  it("reduces a broken packer's failure to the smallest value that still fails", async () => {
    expect(await shrink(NESTED, largeInt)).toEqual(int(65536));
  });

  it("shortens strings", async () => {
    const holdsC = (spec: Spec) => some(spec, (s) => s.t === "str" && s.bytes.includes("63"));
    expect(await shrink(NESTED, holdsC)).toEqual(str("c"));
  });

  it("keeps the containers a failure needs", async () => {
    const longArray = (spec: Spec) => some(spec, (s) => s.t === "array" && s.v.length === 3);
    expect(await shrink(NESTED, longArray)).toEqual({
      t: "array",
      v: [{ t: "nil" }, { t: "nil" }, { t: "nil" }],
    });
  });

  it("returns a spec that diverges when the check cap stops it", async () => {
    for (const cap of [1, 2, 5, 20]) {
      expect(largeInt(await shrink(NESTED, largeInt, cap))).toBe(true);
    }
  });

  it("refuses a spec that does not diverge", async () => {
    await expect(shrink(NESTED, () => false)).rejects.toThrow("does not diverge");
  });
});
