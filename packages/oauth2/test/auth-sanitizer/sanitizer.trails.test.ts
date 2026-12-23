import { describe, expect, it } from "vitest";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { AUTH_SANITIZER as Sanitizer } from "../../lib/auth-sanitizer.js";

describe("Auth::Sanitizer", () => {
  it("filters a key in its camelCase spelling", () => {
    const input = { clientSecret: "x", clientAssertion: "x", ":idToken": "x" };
    expect(Object.values(Sanitizer.sanitize(input) as object)).toEqual(Array(3).fill("[FILTERED]"));
    const string = `{"clientSecret":"abc"} {"clientSecret"=>"abc"} {clientSecret: "abc"} clientSecret=abc`;
    expect(Sanitizer.sanitize(string)).not.toContain("abc");
  });

  it("filters to the end of a value holding a character only JS counts as space or newline", () => {
    expect(Sanitizer.sanitize("token=a\u00a0b")).toBe("token=[FILTERED]");
    expect(Sanitizer.sanitize('{"token":"a\u2028b"}')).toBe('{"token":"[FILTERED]"}');
  });

  it("finds a word boundary where Ruby does", () => {
    expect(Sanitizer.sanitize("ключ=abc", { filteredKeys: ["ключ"] })).toBe("ключ=[FILTERED]");
    expect(Sanitizer.sanitize("étoken=abc ①token=abc")).toBe("étoken=abc ①token=[FILTERED]");
    expect(Sanitizer.sanitize("--k=2", { filteredKeys: ["--k"] })).toBe("--k=2");
  });

  it("writes a label holding $ as it is", () => {
    expect(Sanitizer.sanitize("Authorization: x", { label: "$1$&" })).toBe('Authorization: "$1$&"');
  });

  it("keeps the keys of a Hash, and a __proto__ key as data", () => {
    const hash = new Hash<unknown, unknown>().set(1, "token=a").set("token", "a");
    expect([...(Sanitizer.sanitize(hash) as Map<unknown, unknown>)]).toEqual([
      [1, "token=[FILTERED]"],
      ["token", "[FILTERED]"],
    ]);
    const parsed = Sanitizer.sanitize(JSON.parse('{"__proto__":{"token":"a"}}')) as object;
    expect(Object.entries(parsed)).toEqual([["__proto__", { token: "[FILTERED]" }]]);
  });

  it("filters a binary String and keeps its other bytes", () => {
    const bytes = (text: string) => Uint8Array.from([0xff, ...new TextEncoder().encode(text)]);
    const result = Sanitizer.sanitize(bytes("token=abc123&a=é"), { label: "[ФИЛЬТР]" });
    expect(result).toEqual(bytes("token=[ФИЛЬТР]&a=é"));
  });

  it("reads and writes the attributes of the wrapped logger through method_missing", () => {
    const underlying = new Logger(null);
    const logger = new Sanitizer.SanitizedLogger(underlying) as unknown as Logger;
    logger.datetimeFormat = "%Y";
    expect(underlying.datetimeFormat).toBe("%Y");
    expect(logger.datetimeFormat).toBe("%Y");
    expect(logger.isDebug()).toBe(true);
    const unknown = logger as unknown as Record<string, unknown>;
    expect(unknown.nonexistent).toBeUndefined();
    expect(() => (unknown.nonexistent = 1)).toThrow(NoMethodError);
  });
});
