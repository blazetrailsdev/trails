import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import { RuleTester } from "eslint";
import { describe, expect, it } from "vitest";
import rule from "./no-function-name-as-module-name.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixtureDir = path.join(__dirname, "fixtures", "no-function-name-as-module-name");
const filename = path.join(fixtureDir, "file.ts");

const parser = (await import("typescript-eslint")).parser;

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: "module",
    parser,
    parserOptions: {
      project: "./tsconfig.json",
      tsconfigRootDir: fixtureDir,
      disallowAutomaticSingleRunInference: true,
    },
  },
});

const valid = (code) => ({ code, filename });
const invalid = (code) => ({ code, filename, errors: [{ messageId: "functionName" }] });

tester.run("no-function-name-as-module-name", rule, {
  valid: [
    valid("declare const r: { name: string }; r.name;"),
    valid("declare const f: () => void; f.name;"),
    valid("class X { name = 'a'; m() { return this.name; } }"),
    valid("declare const x: unknown; (x as { name: string }).name;"),
    valid("declare let k: { name: string }; k.name = 'a';"),
    valid("class X {} declare const k: typeof X & { name: string }; k.name;"),
  ],
  invalid: [
    invalid("class X {} X.name;"),
    invalid("declare const e: Error; e.constructor.name;"),
    invalid("class X { static key() { return this.name; } }"),
    invalid("type AnyClass = new (...args: any[]) => unknown; declare const k: AnyClass; k.name;"),
    invalid("abstract class X {} declare const k: typeof X | undefined; k?.name;"),
  ],
});

describe("no-function-name-as-module-name enrollment", () => {
  it("is only-grow and enrolls activesupport", () => {
    const enrolled = JSON.parse(
      fs.readFileSync(path.join(__dirname, "no-function-name-as-module-name.json"), "utf8"),
    );
    expect(enrolled).toEqual(expect.arrayContaining(["activesupport"]));
  });
});
