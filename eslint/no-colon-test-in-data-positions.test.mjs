import { existsSync } from "node:fs";
import { RuleTester } from "eslint";
import { describe, expect, it } from "vitest";
import rule, { DATA_POSITION_FILES } from "./no-colon-test-in-data-positions.mjs";

const tester = new RuleTester({
  languageOptions: {
    parser: (await import("typescript-eslint")).parser,
    ecmaVersion: 2022,
    sourceType: "module",
  },
});

const error = (form) => [{ messageId: "colonTest", data: { form } }];

tester.run("no-colon-test-in-data-positions", rule, {
  valid: [
    'const name = typeof x === "symbol" ? x.description : x;',
    'import { toSym } from "@blazetrails/ruby-compat/object";',
    'import { isSymbol } from "./predicates.js";',
    'path.startsWith("/");',
    'path.endsWith(":");',
    "/^a:/.test(x);",
    "/^(?:a|b)/.test(x);",
    "/^[a-z]+:/.test(x);",
  ],
  invalid: [
    {
      code: 'import { isSymbol } from "@blazetrails/ruby-compat/symbol";',
      errors: error("isSymbol"),
    },
    { code: 'import { isSymbol as s } from "../symbol.js";', errors: error("isSymbol") },
    {
      code: 'import { symbolToS } from "@blazetrails/ruby-compat";',
      errors: error("symbolToS"),
    },
    { code: 'x.startsWith(":");', errors: error('startsWith(":")') },
    { code: "/^:/.test(x);", errors: error("/^:/") },
    { code: 'x.replace(/^:/, "");', errors: error("/^:/") },
    { code: "x.match(/^:(.*)$/s);", errors: error("/^:(.*)$/s") },
    { code: "x.match(/^(:?)(\\w+)/); x.match(/^(:)/);", errors: 2 },
  ],
});

describe("no-colon-test-in-data-positions.json", () => {
  it("lists existing files, sorted and once each", () => {
    expect(DATA_POSITION_FILES).toEqual([...new Set(DATA_POSITION_FILES)].sort());
    expect(DATA_POSITION_FILES.filter((file) => !existsSync(file))).toEqual([]);
  });
});
