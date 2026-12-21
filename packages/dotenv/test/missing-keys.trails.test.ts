import { describe, expect, it } from "vitest";

import { Dotenv } from "../lib/dotenv.js";

describe("Dotenv::MissingKeys", () => {
  it("names one missing key in the singular", () => {
    expect(new Dotenv.MissingKeys(["A"]).message).toBe('Missing required configuration key: ["A"]');
  });

  it("names several missing keys in the plural", () => {
    expect(new Dotenv.MissingKeys(["A", "B"]).message).toBe(
      'Missing required configuration keys: ["A", "B"]',
    );
  });

  it("is a Dotenv::Error", () => {
    expect(new Dotenv.MissingKeys(["A"])).toBeInstanceOf(Dotenv.Error);
  });
});
