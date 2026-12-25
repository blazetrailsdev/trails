import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { OUT, SRC, translate } from "./generate-sanitize-relaxed.js";

describe("generate-sanitize-relaxed", () => {
  it("reproduces the committed relaxed config", async () => {
    expect(translate(await readFile(SRC, "utf8"))).toBe(await readFile(OUT, "utf8"));
  });
});
