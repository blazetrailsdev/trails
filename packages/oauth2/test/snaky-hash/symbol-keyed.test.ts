import { describe, expect, it } from "vitest";
import { SnakyHash } from "../../lib/snaky-hash/snaky-hash.js";
import { itBehavesLikeASnakyHashInstance } from "./support/a-snaked-hash-instance.js";

describe("SnakyHash::SymbolKeyed", () => {
  itBehavesLikeASnakyHashInstance(SnakyHash.SymbolKeyed);

  it("can transform keys to symbol", () => {
    const a = new SnakyHash.SymbolKeyed({ asd: "asd" });
    const b = a.transformKeys((key) => key);
    expect(b.keys()).toEqual([Symbol.for("asd")]);
    expect(b.get(Symbol.for("asd"))).toBe("asd");
  });
});
