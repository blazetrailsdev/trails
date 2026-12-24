import { XXH3 } from "@blazetrails/redis";
import { pack } from "@blazetrails/ruby-compat/array";
import { describe, expect, it } from "vitest";

const KNOWN_ANSWERS = new Map<string, string>([
  ["", "2d06800538d394c2"],
  ["a", "e6c632b61e964e1f"],
  ["bar", "d463c860a032d362"],
  ["hello", "9555e8555c62dcfd"],
  ["12345", "f34099ede96b5581"],
  ["The quick brown fox jumps over the lazy dog", "ce7d19a5418fb365"],
]);

const BOUNDARY_LENGTH_ANSWERS = new Map<number, string>([
  [0, "2d06800538d394c2"],
  [1, "c44bdff4074eecdb"],
  [3, "e7a0b893acc4c816"],
  [4, "6dfdaf466aba9921"],
  [8, "2750a284f571fd64"],
  [9, "0096478f0ea7546c"],
  [16, "549372e2d807a4d7"],
  [17, "102159dcd91c46ed"],
  [32, "90a4ff159d756f6b"],
  [64, "4850eb2c223669c8"],
  [96, "6007942bafb4fee2"],
  [128, "7d7621117bd16302"],
  [129, "b8c9e51cf6d3cc26"],
  [161, "a7a0721ab34cb5dd"],
  [193, "eac3ca8246bace89"],
  [240, "07049e1af92dea00"],
  [241, "a1c346f69bc74726"],
  [1024, "254cff95981830a8"],
  [1025, "e9280b8619a003c9"],
  [4096, "5667cd2f59106bff"],
]);

describe("XXH3Test", () => {
  it("known answer vectors", () => {
    for (const [value, expected] of KNOWN_ANSWERS) {
      expect(XXH3.hexdigest(value), `hexdigest(${JSON.stringify(value)})`).toBe(expected);
    }
  });

  it("boundary length vectors", () => {
    for (const [len, expected] of BOUNDARY_LENGTH_ANSWERS) {
      const value = Uint8Array.from({ length: len }, (_, i) => (i * 2_654_435_761) % 256);
      expect(XXH3.hexdigest(value), `hexdigest(length ${len})`).toBe(expected);
    }
  });

  it("hexdigest is deterministic", () => {
    expect(XXH3.hexdigest("some value")).toBe(XXH3.hexdigest("some value"));
  });

  it("hexdigest is sixteen lowercase hex characters", () => {
    expect(XXH3.hexdigest("anything")).toMatch(/^[0-9a-f]{16}$/);
  });

  it("hexdigest differs for different values", () => {
    expect(XXH3.hexdigest("bar")).not.toBe(XXH3.hexdigest("foo"));
  });

  it("hexdigest coerces non string values", () => {
    expect(XXH3.hexdigest(12_345)).toBe(XXH3.hexdigest("12345"));
  });

  it("hexdigest handles binary data", () => {
    const binary = pack([...Array(256).keys()], "C*");
    expect(XXH3.hexdigest(binary)).toMatch(/^[0-9a-f]{16}$/);
  });
});
