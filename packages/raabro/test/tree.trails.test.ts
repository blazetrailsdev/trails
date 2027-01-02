import { describe, expect, it } from "vitest";
import { Input, Raabro } from "../lib/raabro.js";

describe("Raabro::Tree#symbol (trails)", () => {
  it("tells input that starts with a colon from the name after it", () => {
    const symbol = (input: string): string =>
      Raabro.rex(null, new Input(input), /:?[a-z]+/i)!.symbol();
    expect(symbol("Any")).toBe(":Any");
    expect(symbol(":Any")).toBe("::Any");
  });
});
