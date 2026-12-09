import { describe, expect, it } from "vitest";
import { Gem } from "@blazetrails/ruby-compat";
import { VERSION, gemVersion } from "../lib/gem-version.js";

describe("ActiveStorage.gem_version", () => {
  it("is a Gem::Version built from VERSION::STRING", () => {
    expect(VERSION.STRING).toBe("8.1.4.1");
    expect(gemVersion()).toBeInstanceOf(Gem.Version);
    expect(gemVersion().version).toBe(VERSION.STRING);
  });
});
