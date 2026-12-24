import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { typeCheck } from "./support/type-check.js";

const PREAMBLE: [pattern: RegExp, line: string][] = [
  [/\bBase\b|\bApplicationRecord\b/, 'import { Base } from "@blazetrails/activerecord";'],
  [/\bMigration\b/, 'import { Migration } from "@blazetrails/activerecord";'],
  [/\bStrongMigrations\b/, 'import { StrongMigrations } from "@blazetrails/strong-migrations";'],
  [/\bApplicationRecord\b/, "class ApplicationRecord extends Base {}"],
  [/await User\b/, 'import { Base as User } from "@blazetrails/activerecord";'],
];

it("the code blocks in the README type-check", () => {
  const readme = readFileSync(resolve(import.meta.dirname, "../README.md"), "utf8");
  const blocks = [...readme.matchAll(/^( *)```ts\n([\s\S]*?)^ *```$/gm)].map(([, , code]) => code);
  expect(blocks.length).toBeGreaterThan(40);
  const files = Object.fromEntries(
    blocks.map((code, index) => {
      const preamble = PREAMBLE.filter(([pattern]) => pattern.test(code)).map(([, line]) => line);
      const strong = 'import "@blazetrails/strong-migrations";';
      return [`block-${index}`, [strong, ...preamble, code].join("\n")];
    }),
  );
  expect(typeCheck({ ...files, control: "const x: string = 1;" })).toMatch(/^control\.ts.*\n$/);
});
