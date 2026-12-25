import { describe, expect, it } from "vitest";
import { main } from "../lib/app-compare.js";

describe("parity:app", () => {
  it("names the apps it knows when given another", async () => {
    await expect(main(["nosuch"])).rejects.toThrow("unknown app nosuch; known: writebook");
  });
});
