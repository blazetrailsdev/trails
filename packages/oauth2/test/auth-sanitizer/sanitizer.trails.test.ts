import { describe, expect, it } from "vitest";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { AUTH_SANITIZER as Sanitizer } from "../../lib/auth-sanitizer.js";

describe("Auth::Sanitizer", () => {
  it("filters a key wherever its snake_case or camelCase spelling is filtered", () => {
    const input = { clientSecret: "x", clientAssertion: "x", ":idToken": "x" };
    expect(Object.values(Sanitizer.sanitize(input) as object)).toEqual(Array(3).fill("[FILTERED]"));
    expect(Sanitizer.sanitize({ clientId: "x" })).toEqual({ clientId: "x" });
    expect(Sanitizer.sanitize({ my_key: "x" }, { filteredKeys: ["myKey"] })).toEqual({
      my_key: "[FILTERED]",
    });
    for (const string of [
      '{"clientSecret":"abc123"}',
      '{"clientSecret"=>"abc123"}',
      '{clientSecret: "abc123"}',
      "clientSecret=abc123",
    ]) {
      expect(Sanitizer.sanitize(string)).not.toContain("abc123");
    }
  });

  it("filters to the end of a value holding a character only JS counts as space or newline", () => {
    expect(Sanitizer.sanitize("token=a\u00a0b")).toBe("token=[FILTERED]");
    expect(Sanitizer.sanitize('{"token":"a\u2028b"}')).toBe('{"token":"[FILTERED]"}');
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
    const bytes = Uint8Array.from([0xff, ...new TextEncoder().encode("token=abc123&a=b")]);
    expect(Sanitizer.sanitize(bytes)).toEqual(
      Uint8Array.from([0xff, ...new TextEncoder().encode("token=[FILTERED]&a=b")]),
    );
  });

  it("reads and writes the attributes of the wrapped logger through method_missing", () => {
    const underlying = new Logger(new StringIO());
    const logger = new Sanitizer.SanitizedLogger(underlying) as unknown as Logger;
    logger.datetimeFormat = "%Y";
    expect(underlying.datetimeFormat).toBe("%Y");
    expect(logger.datetimeFormat).toBe("%Y");
    expect(logger.isDebug()).toBe(true);
    expect((logger as unknown as Record<string, unknown>).nonexistent).toBeUndefined();
  });
});
