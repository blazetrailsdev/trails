/**
 * `pnpm guards`: every test that compares a hand-kept list with the tree, and
 * nothing else. Run it after adding a package, a test file, a script or a CI job,
 * to see every list that needs a row at once.
 *
 * `guards.json` names the tests, by file and a piece of the title. A piece that no
 * longer matches a title in its file fails the run.
 */
import { spawnSync } from "child_process";
import { readFileSync } from "fs";
import * as path from "path";

export const description = "run every test that holds a hand-kept list to the tree";

const ROOT_DIR = path.resolve(import.meta.dirname, "../../..");
const WEBSITE = "packages/website/";

export type Guards = Readonly<Record<string, readonly string[]>>;

export function readGuards(): Guards {
  return JSON.parse(readFileSync(path.join(import.meta.dirname, "guards.json"), "utf8")) as Guards;
}

/** The `file: title` pairs whose title piece `read(file)` does not hold. */
export function unmatched(guards: Guards, read: (file: string) => string): string[] {
  return Object.entries(guards).flatMap(([file, titles]) => {
    const text = read(file);
    return titles.filter((title) => !text.includes(title)).map((title) => `${file}: ${title}`);
  });
}

/** The `-t` pattern that selects exactly `guards`' titles. */
export function titlePattern(guards: Guards): string {
  const titles = [...new Set(Object.values(guards).flat())];
  return titles.map((title) => title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
}

function vitest(guards: Guards, cwd: string, argv: readonly string[]): boolean {
  const files = Object.keys(guards).map((file) => path.relative(cwd, path.join(ROOT_DIR, file)));
  const args = ["exec", "vitest", "run", ...files, "-t", titlePattern(guards), ...argv];
  return spawnSync("pnpm", args, { cwd, stdio: "inherit" }).status === 0;
}

export function main(argv: readonly string[]): number {
  const guards = readGuards();
  const gone = unmatched(guards, (file) => readFileSync(path.join(ROOT_DIR, file), "utf8"));
  if (gone.length > 0) {
    console.error(`guards.json names tests that do not exist:\n${gone.join("\n")}`);
    return 1;
  }
  // The website runs its own vitest, outside the root config.
  const pick = (website: boolean): Guards =>
    Object.fromEntries(
      Object.entries(guards).filter(([file]) => file.startsWith(WEBSITE) === website),
    );
  const results = [
    vitest(pick(false), ROOT_DIR, argv),
    vitest(pick(true), path.join(ROOT_DIR, WEBSITE), argv),
  ];
  return results.every(Boolean) ? 0 : 1;
}
