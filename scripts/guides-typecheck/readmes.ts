/**
 * Type-check the TypeScript code blocks in each published package's README,
 * the package's page on npm.
 *
 * Unlike a guide's, a block here gets no `any` preamble, since a call on `any`
 * checks nothing: a hidden `<!-- typecheck:setup … -->` comment before it
 * declares the names it uses. `<!-- typecheck:skip -->` leaves a block out. The
 * blocks of a README that declares a model compile with `trails-tsc`, a program
 * per README, since two READMEs name different models `Post`.
 *
 * `parity/readme-typecheck-pending.json` lists the READMEs that fail. `--all`
 * prints their errors too, and a package name checks that README alone.
 */
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { ScriptTarget } from "typescript/ast";
import { flattenDiagnosticMessage, ModuleKind } from "typescript/sync";
import { tsApi } from "../../packages/parity/lib/parse-source.js";
import { publishedPackages, REPO_ROOT } from "../type-tests/type-tests.js";
import { extractBlocks, remapDiagnostics, type Block } from "./check.js";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PENDING = path.join(REPO_ROOT, "parity/readme-typecheck-pending.json");
const TSC = path.join(REPO_ROOT, "node_modules/.bin/tsc");
const TRAILS_TSC = path.join(REPO_ROOT, "packages/activerecord-cli/bin/trails-tsc.js");

/** Whether a block declares a class whose static block or base `trails-tsc` reads. */
export function declaresModel(code: string): boolean {
  return /\bextends\s+(?:ApplicationRecord|(?:ActiveRecord\.)?Base)\b|\bstatic \{/.test(code);
}

/** The errors in `tsc` output already mapped to `packages/<name>/README.md`, by package. */
export function errorsByPackage(output: string): Map<string, string[]> {
  const errors = new Map<string, string[]>();
  for (const error of output.split(/\n(?=\S)/)) {
    const name = /^packages\/([^/]+)\/README\.md:\d+:\d+: error TS/.exec(error)?.[1];
    if (name !== undefined) errors.set(name, [...(errors.get(name) ?? []), error.trimEnd()]);
    else if (error.trim() !== "") throw new Error(`the README check failed:\n${output}`);
  }
  return errors;
}

/** READMEs that fail and are not on `pending`, or are on it and pass. */
export function readmeFaults(
  pending: readonly string[],
  errors: ReadonlyMap<string, readonly string[]>,
): string[] {
  const faults = [...errors]
    .filter(([name]) => !pending.includes(name))
    .map(([name, found]) => `packages/${name}/README.md: ${found.length} type errors`);
  for (const name of pending) {
    if (!errors.has(name)) {
      faults.push(
        `packages/${name}/README.md type-checks: take it off parity/${path.basename(PENDING)}`,
      );
    }
  }
  return faults;
}

/**
 * The parse errors of a block. `tsc` checks no types in a program that has one,
 * so a block that does not parse stays out of it.
 */
export function syntaxErrors({ file, startLine, code }: Block): string[] {
  const { diagnostics = [] } = tsApi().transpileModule(code, {
    reportDiagnostics: true,
    compilerOptions: { target: ScriptTarget.ESNext, module: ModuleKind.ESNext },
  });
  return diagnostics.map((diagnostic) => {
    const before = code.slice(0, diagnostic.pos).split("\n");
    const at = `${startLine + before.length - 1}:${before.at(-1)!.length + 1}`;
    const message = flattenDiagnosticMessage(diagnostic, "\n");
    return `${path.relative(REPO_ROOT, file)}:${at}: error TS${diagnostic.code}: ${message}`;
  });
}

async function compile(root: string, name: string, blocks: readonly Block[]): Promise<string> {
  const dir = path.join(root, name);
  fs.mkdirSync(path.join(dir, "blocks"), { recursive: true });
  const byIndex = new Map<number, Block>();
  for (const [i, block] of blocks.entries()) {
    const preamble = block.setup === undefined ? "" : `${block.setup}\n`;
    const startLine = block.startLine - (preamble.split("\n").length - 1);
    byIndex.set(i, { ...block, startLine });
    const readme = path.basename(path.dirname(block.file)).replace(/\W/g, "_");
    fs.writeFileSync(
      path.join(dir, `blocks/${readme}__L${block.startLine}__${i}.ts`),
      `${preamble}${block.code}\nexport {};\n`,
    );
  }
  const tsconfig = path.join(dir, "tsconfig.json");
  const config = {
    extends: path.relative(dir, path.join(REPO_ROOT, "tsconfig.dx-tests.json")),
    include: ["blocks/*.ts"],
    exclude: [],
  };
  fs.writeFileSync(tsconfig, JSON.stringify(config));
  const [command, ...args] = blocks.some(({ code }) => declaresModel(code))
    ? [process.execPath, TRAILS_TSC, "-p", tsconfig]
    : [TSC, "-p", tsconfig, "--pretty", "false"];
  const child = spawn(command, args, { cwd: dir });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const code = await new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  if (code === 0) return "";
  return remapDiagnostics(output, byIndex, REPO_ROOT) || `tsc exited ${code}`;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const only = args.filter((arg) => !arg.startsWith("--"));
  const readmes = new Map<string, Block[]>();
  for (const name of only.length > 0 ? only : publishedPackages()) {
    const file = path.join(REPO_ROOT, "packages", name, "README.md");
    if (!fs.existsSync(file)) continue;
    const { blocks } = extractBlocks(file, fs.readFileSync(file, "utf8"));
    if (blocks.length > 0) readmes.set(name, blocks);
  }
  const all = [...readmes.values()].flat();
  const errors = new Map<string, string[]>();
  const programs = new Map<string, Block[]>([["plain", []]]);
  for (const [name, blocks] of readmes) {
    const checked: Block[] = [];
    for (const block of blocks) {
      if (block.skip) continue;
      const broken = syntaxErrors(block);
      if (broken.length === 0) checked.push(block);
      else errors.set(name, [...(errors.get(name) ?? []), ...broken]);
    }
    if (checked.some(({ code }) => declaresModel(code))) programs.set(`model-${name}`, checked);
    else programs.get("plain")!.push(...checked);
  }

  const parent = path.join(SCRIPT_DIR, ".tmp");
  fs.mkdirSync(parent, { recursive: true });
  const root = fs.mkdtempSync(path.join(parent, "readmes-"));
  try {
    const queue = [...programs].filter(([, blocks]) => blocks.length > 0);
    const work = async (): Promise<void> => {
      for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
        const output = await compile(root, ...next);
        for (const [name, found] of errorsByPackage(output)) {
          errors.set(name, [...(errors.get(name) ?? []), ...found]);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(os.availableParallelism(), 4) }, work));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }

  const listed = JSON.parse(fs.readFileSync(PENDING, "utf8")) as string[];
  const pending = only.length > 0 ? listed.filter((name) => only.includes(name)) : listed;
  const lines = new Set([...errors.values()].flat().map((e) => /^\S+?:\d+/.exec(e)?.[0]));
  const failing = all.filter(({ file, startLine, code }) => {
    const readme = path.relative(REPO_ROOT, file);
    return code.split("\n").some((_, i) => lines.has(`${readme}:${startLine + i}`));
  });
  console.log(
    `README blocks: ${all.length} in ${readmes.size} packages, ` +
      `${all.filter(({ skip }) => skip).length} skipped, ${failing.length} failing`,
  );
  for (const [name, found] of [...errors].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const isPending = pending.includes(name);
    console.log(`${name}: ${found.length}${isPending ? " (pending)" : ""}`);
    if (!isPending || args.includes("--all")) for (const error of found) console.error(error);
  }
  const faults = readmeFaults(pending, errors);
  for (const fault of faults) console.error(fault);
  if (faults.length > 0) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
