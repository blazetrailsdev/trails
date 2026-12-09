import { describe, expect, it } from "vitest";
import { File } from "@blazetrails/ruby-compat";
import { Trails } from "../lib/trails.js";

describe("Trails.RAILS_VERSION", () => {
  it("names the Rails version the vendored tree mirrors", async () => {
    const sources = await File.readAsync(`${import.meta.dirname}/../../../vendor/sources.ts`);
    const ref = /name: "rails",\s+origin: \{[^}]*?ref: "v([^"]+)"/.exec(sources)![1];
    const { MAJOR, MINOR, TINY, PRE, STRING } = Trails.RAILS_VERSION;
    expect(STRING).toBe(ref);
    expect([MAJOR, MINOR, TINY, PRE].join(".")).toBe(STRING);
  });

  it("is not trails' own version", () => {
    expect(Trails.version()).not.toBe(Trails.RAILS_VERSION.STRING);
  });
});
