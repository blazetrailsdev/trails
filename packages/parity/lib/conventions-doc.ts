#!/usr/bin/env -S pnpm exec tsx
/**
 * Generate (or verify) the agent-facing Ruby→TypeScript conventions doc from
 * the live tables in conventions.ts — so the doc can never drift from the
 * rules parity:api actually applies.
 *
 * Usage:
 *   pnpm parity:api:conventions            # write the doc
 *   pnpm parity:api:conventions --check    # exit 1 if the doc is out of date (CI)
 *
 * The rendered Markdown is run through Prettier (with the repo config) before
 * writing and before comparing, so the committed file is byte-identical to a
 * `prettier --write` and the repo-wide `prettier --check .` stays green.
 */

import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import * as prettier from "prettier";
import { explainConventions } from "./conventions.js";

export const description = "generate (or --check) docs/ruby-ts-conventions.md from the live tables";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const DOC_PATH = path.join(ROOT_DIR, "docs", "ruby-ts-conventions.md");

async function render(): Promise<string> {
  const config = await prettier.resolveConfig(DOC_PATH);
  return prettier.format(explainConventions(), { ...config, parser: "markdown" });
}

export async function main(argv: string[] = []): Promise<void> {
  const check = argv.includes("--check");
  const expected = await render();
  const rel = path.relative(ROOT_DIR, DOC_PATH);

  if (check) {
    const actual = fs.existsSync(DOC_PATH) ? fs.readFileSync(DOC_PATH, "utf-8") : "";
    if (actual !== expected) {
      console.error(
        `${rel} is out of date.\nRun \`pnpm parity:api:conventions\` and commit the result.`,
      );
      process.exit(1);
    }
    console.log(`${rel} is up to date.`);
    return;
  }

  fs.writeFileSync(DOC_PATH, expected);
  console.log(`Wrote ${rel}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
