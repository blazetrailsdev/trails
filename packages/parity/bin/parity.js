#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { register } from "tsx/esm/api";

register();

const LIB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../lib");
const ROOT = path.resolve(LIB, "../../..");
const { COMMANDS } = await import(pathToFileURL(path.join(LIB, "commands.ts")).href);

async function description(command) {
  if ("exec" in command) return command.description;
  if ("chain" in command)
    return `runs ${command.chain.map((s) => s.join(" ").replace(/^parity:/, "")).join(", then ")}`;
  const text = await readFile(path.join(LIB, command.module), "utf8");
  return /^export const description =\s*"([^"]*)";/m.exec(text)?.[1] ?? "";
}

async function help() {
  const names = Object.keys(COMMANDS).sort();
  const width = Math.max(...names.map((n) => n.length));
  const lines = await Promise.all(
    names.map(
      async (n) =>
        `  ${n.replace(/^parity:/, "").padEnd(width)}  ${await description(COMMANDS[n])}`,
    ),
  );
  return `usage: parity <gate> [args]\n\n${lines.join("\n")}`;
}

function needsHeap(heap) {
  if (heap === undefined) return false;
  const flags = [...process.execArgv, ...(process.env.NODE_OPTIONS ?? "").split(/\s+/)];
  return !flags.some((f) => f.startsWith("--max-old-space-size"));
}

// A gate module reads its arguments off `process.argv` below `main` as well
// (compare.ts, the manifest builders orchestrate.ts imports), as it did when it
// ran as its own script; so `process.argv` is set to that script's shape, after
// the import so the module's own run-as-script guard stays false.
async function run(name, args) {
  const command = COMMANDS[name];
  if ("exec" in command) {
    const [program, ...rest] = command.exec;
    const result = spawnSync(program, [...rest, ...args], { stdio: "inherit", cwd: LIB });
    if (result.error) throw result.error;
    return result.status ?? 1;
  }
  if ("chain" in command) {
    Object.assign(process.env, command.env);
    for (const [step, ...stepArgs] of command.chain) {
      const code = await run(step, [...stepArgs, ...args]);
      if (code !== 0) return code;
      args = [];
    }
    return 0;
  }
  const file = path.join(LIB, command.module);
  const mod = await import(pathToFileURL(file).href);
  const argv = [...(command.args ?? []), ...args];
  process.argv = [process.argv[0], file, ...argv];
  const result = await mod.main(argv);
  if (typeof result === "string") console.log(result);
  return typeof result === "number" ? result : (process.exitCode ?? 0);
}

const [name, ...args] = process.argv.slice(2);
if (name === undefined || name === "--help" || name === "-h") {
  console.log(await help());
  process.exit(name === undefined ? 1 : 0);
}
const key = Object.hasOwn(COMMANDS, `parity:${name}`) ? `parity:${name}` : name;
if (!Object.hasOwn(COMMANDS, key)) {
  console.error(`parity: unknown gate "${name}" (run \`parity --help\` for the list)`);
  process.exit(1);
}
if (needsHeap(COMMANDS[key].heap)) {
  const result = spawnSync(
    process.execPath,
    [`--max-old-space-size=${COMMANDS[key].heap}`, fileURLToPath(import.meta.url), name, ...args],
    { stdio: "inherit" },
  );
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}
process.chdir(ROOT);
try {
  process.exit(await run(key, args));
} catch (err) {
  console.error(err instanceof Error ? (err.stack ?? err.message) : err);
  process.exit(1);
}
