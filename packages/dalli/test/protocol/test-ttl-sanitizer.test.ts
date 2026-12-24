import "../helper.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { TtlSanitizer } from "../../lib/protocol/ttl-sanitizer.js";

const rand = (n: number) => Math.floor(Math.random() * n);

describe("Dalli::Protocol::TtlSanitizer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("sanitize", () => {
    for (const [kind, toArg] of [
      ["an integer", (i: number) => i],
      ["a string", (i: number) => String(i)],
    ] as const) {
      describe(`when the argument is ${kind}`, () => {
        describe("when the value is less than 30 days in seconds", () => {
          it("just returns the value", () => {
            const argValueAsI = rand(30 * 24 * 60 * 60 + 1);
            expect(TtlSanitizer.sanitize(toArg(argValueAsI))).toBe(argValueAsI);
          });
        });

        describe("when the value is more than 30 days in seconds, but less than the current timestamp", () => {
          it("converts to a future timestamp", () => {
            const argValueAsI = 30 * 24 * 60 * 60 + 1 + rand(100 * 24 * 60 * 60);
            const now = 1_634_706_177;
            vi.spyOn(TtlSanitizer, "currentTimestamp").mockReturnValue(now);
            expect(TtlSanitizer.sanitize(toArg(argValueAsI))).toBe(argValueAsI + now);
          });
        });

        describe("when the value is more than the current timestamp", () => {
          it("just returns the value", () => {
            const now = 1_634_706_177;
            const argValueAsI = now + 1 + rand(100 * 24 * 60 * 60);
            vi.spyOn(TtlSanitizer, "currentTimestamp").mockReturnValue(now);
            expect(TtlSanitizer.sanitize(toArg(argValueAsI))).toBe(argValueAsI);
          });
        });
      });
    }

    it("raises on a String that is not a whole number", () => {
      for (const bad of ["abc", "10x", "1.5", ""]) {
        expect(() => TtlSanitizer.sanitize(bad)).toThrow(ArgumentError);
      }
    });
  });
});
