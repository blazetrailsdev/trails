import { execFileSync } from "child_process";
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
      { filename, code: "/** @nativeForm none */\nfunction k() {}\nexport { k, k as kk };" },
      { filename, code: "const ONE = 1;\nexport const one = ONE;\nexport { ONE };" },
      { filename, code: 'export { k } from "./k.js";' },
    ],
    invalid: [
      {
        filename,
        code: "/** @noRailsEquivalent PERMANENT */\nexport function g() {}",
        errors: [{ messageId: "missing" }],
      },
      { filename, code: "export const h = () => 1;", errors: [{ messageId: "missing" }] },
      {
        filename,
        code: "function k() {}\nexport { k as kk };",
        errors: [{ messageId: "missing" }],
      },
      {
        filename,
        code: "/** @nativeForm none */\nexport function k() {}\nexport const kk = k;",
        errors: [{ messageId: "missing" }],
      },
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

function atMergeBase(file) {
  try {
    const base = execFileSync("git", ["merge-base", "origin/main", "HEAD"], { encoding: "utf8" });
    return JSON.parse(
      execFileSync("git", ["show", `${base.trim()}:${file}`], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }),
    );
  } catch {
    return undefined;
  }
}

describe("the native-form ratchets, against the merge-base with origin/main", () => {
  it("ruby-compat-native-form-untagged.json only shrinks", (ctx) => {
    const base = atMergeBase("eslint/ruby-compat-native-form-untagged.json");
    if (base === undefined) ctx.skip();
    expect([...UNTAGGED_FILES].filter((rel) => !base.includes(rel))).toEqual([]);
  });

  it("ruby-compat-native-required.json only grows", (ctx) => {
    const base = atMergeBase("eslint/ruby-compat-native-required.json");
    if (base === undefined) ctx.skip();
    const now = JSON.parse(
      fs.readFileSync(path.join(__dirname, "ruby-compat-native-required.json"), "utf8"),
    );
    expect(Object.keys(base).filter((name) => !(name in now))).toEqual([]);
  });
});
