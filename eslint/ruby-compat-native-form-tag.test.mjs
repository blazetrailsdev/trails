import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import { Linter, RuleTester } from "eslint";
import { describe, expect, it } from "vitest";
import rule, { UNTAGGED_FILES } from "./ruby-compat-native-form-tag.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const lib = path.join(__dirname, "..", "packages", "ruby-compat", "lib");
const parser = (await import("typescript-eslint")).parser;
const filename = path.join(lib, "native-form-fixture.ts");

new RuleTester({ languageOptions: { parser, sourceType: "module" } }).run(
  "ruby-compat-native-form-tag",
  rule,
  {
    valid: [
      { filename, code: "/** @nativeForm none */\nexport function strip(s: string) { return s; }" },
      {
        filename,
        code: "/** @nativeForm `xs.includes(x)` kinds=array */\nexport function f(a: number): number;\nexport function f(a: unknown) { return a; }",
      },
      { filename, code: "export class Foo {}\nexport const ONE = 1;" },
      { filename: path.join(__dirname, "elsewhere.ts"), code: "export function g() {}" },
    ],
    invalid: [
      {
        filename,
        code: "/** @noRailsEquivalent PERMANENT */\nexport function g() {}",
        errors: [{ messageId: "missing" }],
      },
      { filename, code: "export const h = () => 1;", errors: [{ messageId: "missing" }] },
    ],
  },
);

describe("ruby-compat-native-form-untagged.json", () => {
  it("lists only files that still export an untagged function", () => {
    const linter = new Linter({ configType: "flat" });
    const config = [
      {
        files: ["**/*.ts"],
        languageOptions: { parser },
        plugins: { b: { rules: { r: rule } } },
        rules: { "b/r": ["error", { held: false }] },
      },
    ];
    const done = [...UNTAGGED_FILES].filter((rel) => {
      const file = path.join(lib, rel);
      const messages = linter.verify(fs.readFileSync(file, "utf8"), config, file);
      return !messages.some((m) => m.ruleId === "b/r");
    });
    expect(done).toEqual([]);
  });
});
