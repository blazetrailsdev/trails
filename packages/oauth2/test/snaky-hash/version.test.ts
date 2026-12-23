import { describe, expect, it } from "vitest";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { SnakyHash } from "../../lib/snaky-hash/snaky-hash.js";

describe("SnakyHash::Version", () => {
  it("is greater than 1.0.0", () => {
    expect(new Gem.Version(SnakyHash.Version.VERSION).compare("1.0.0")! >= 0).toBe(true);
  });
});
