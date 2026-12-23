import { describe, expect, it } from "vitest";
import { SnakyHash } from "../../lib/snaky-hash/snaky-hash.js";
import { itBehavesLikeASnakyHashInstance } from "./support/a-snaked-hash-instance.js";

describe("SnakyHash::StringKeyed", () => {
  itBehavesLikeASnakyHashInstance(SnakyHash.StringKeyed);

  it("can transform keys to string", () => {
    const a = new SnakyHash.StringKeyed({ asd: "asd" });
    const b = a.transformKeys((key) => String(key));
    expect(b.keys()).toEqual(["asd"]);
    expect(b.get("asd")).toBe("asd");
  });
});
