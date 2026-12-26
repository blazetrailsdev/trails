import { describe, expect, it } from "vitest";
import { main } from "../lib/app-compare.js";

describe("parity:app", () => {
  it("names the apps it knows when given another", async () => {
    await expect(main(["nosuch"])).rejects.toThrow("unknown app nosuch; known: writebook");
  });

  it("does not read a level as an app", async () => {
    await expect(main(["--level", "nosuch"])).rejects.toThrow(
      /unknown level nosuch|is not vendored/,
    );
    await expect(main(["nosuch", "--level", "models"])).rejects.toThrow("unknown app nosuch");
  });
});
