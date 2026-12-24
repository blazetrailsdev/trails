import { describe, expect, it } from "vitest";
import { JSON } from "../lib/json.js";
import { Marshal } from "../lib/marshal.js";
import { rbFSend } from "../lib/object.js";
import { isSymbol, rbMethodName, stringToSym } from "../lib/symbol.js";
import { YAML } from "../lib/yaml.js";

describe("the empty Symbol", () => {
  it("has no spelling, a lone colon being the String", () => {
    expect(isSymbol(":")).toBe(false);
    expect(isSymbol(":a")).toBe(true);
  });

  it("is a lone colon from every builder that is handed an empty name", () => {
    expect(stringToSym("")).toBe(":");
    expect(rbFSend("", "intern")).toBe(":");
    expect(rbFSend("", "toSym")).toBe(":");
    expect([...(JSON.parse('{"":1}', { symbolizeNames: true }) as Map<string, number>)]).toEqual([
      [":", 1],
    ]);
    expect([...(YAML.load('"": 1', { symbolizeNames: true }) as Map<string, number>)]).toEqual([
      [":", 1],
    ]);
    expect(YAML.unsafeLoad('--- :""')).toBe(":");
    expect(Marshal.load("\x04\b[\x07:\x00;\x00")).toEqual([":", ":"]);
  });
});

describe("rbMethodName", () => {
  it("inverts the predicate, bang, operator and camelCase spellings", () => {
    expect(rbMethodName("isEmpty")).toBe("empty?");
    expect(rbMethodName("saveBang")).toBe("save!");
    expect(rbMethodName("plus")).toBe("+");
    expect(rbMethodName("equals")).toBe("==");
    expect(rbMethodName("toS")).toBe("to_s");
    expect(rbMethodName("fooBar")).toBe("foo_bar");
    expect(rbMethodName("hasKey")).toBe("has_key?");
    expect(rbMethodName("hasActiveConnections")).toBe("active_connections?");
    expect(rbMethodName("supportsDdlTransactions")).toBe("supports_ddl_transactions?");
  });
});

describe("stringToSym", () => {
  it("spells a String's Symbol with its colon and leaves a Symbol alone", () => {
    expect(stringToSym("too_short")).toBe(":too_short");
    expect(stringToSym(":too_short")).toBe(":too_short");
  });

  it("has no answer for nil, which defines no to_sym", () => {
    expect(() => stringToSym(undefined as unknown as string)).toThrow(TypeError);
  });
});
