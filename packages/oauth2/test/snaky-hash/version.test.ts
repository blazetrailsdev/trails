import { describe, expect, it } from "vitest";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { SnakyHash } from "../../lib/snaky-hash/snaky-hash.js";

describe("SnakyHash::Version", () => {
  it("is greater than 1.0.0", () => {
    expect(new Gem.Version(SnakyHash.Version.VERSION).compare("1.0.0")! >= 0).toBe(true);
  });

  // PERMANENT-SKIP: re-evaluates the version file through AnonymousLoader; an ES module is evaluated once.
  it.skip("executes the version file for coverage without redefining constants", () => {});
});
