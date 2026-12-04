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
  const width = Math.max(...names.map((n) => n.replace(/^parity:/, "").length));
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

async function run(name, args) {
  const command = COMMANDS[name];
  if ("exec" in command) {
    const [program, ...rest] = command.exec;
    const result = spawnSync(program, [...rest, ...args], { stdio: "inherit", cwd: LIB });
    if (result.error) throw result.error;
    return result.status ?? 1;
  }
  if ("chain" in command) {
    const last = command.chain.length - 1;
    for (const [i, [step, ...stepArgs]] of command.chain.entries()) {
      const saved = { ...process.env };
      if (i === 0) Object.assign(process.env, command.env);
      const code = await run(step, i === last ? [...stepArgs, ...args] : stepArgs);
      if (i === 0) {
        for (const k of Object.keys(command.env ?? {})) delete process.env[k];
        Object.assign(process.env, saved);
      }
      if (code !== 0) return code;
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

function exit(code) {
  process.stdout.write("", () => process.stderr.write("", () => process.exit(code)));
}

async function dispatch(name, args) {
  if (name === undefined || name === "--help" || name === "-h") {
    console.log(await help());
    return name === undefined ? 1 : 0;
  }
  const key = Object.hasOwn(COMMANDS, `parity:${name}`) ? `parity:${name}` : name;
  if (!Object.hasOwn(COMMANDS, key)) {
    console.error(`parity: unknown gate "${name}" (run \`parity --help\` for the list)`);
    return 1;
  }
  if (needsHeap(COMMANDS[key].heap)) {
    const result = spawnSync(process.execPath, [fileURLToPath(import.meta.url), name, ...args], {
      stdio: "inherit",
      env: {
        ...process.env,
        NODE_OPTIONS:
          `${process.env.NODE_OPTIONS ?? ""} --max-old-space-size=${COMMANDS[key].heap}`.trim(),
      },
    });
    if (result.error) throw result.error;
    return result.status ?? 1;
  }
  process.chdir(ROOT);
  return run(key, args);
}

const [name, ...args] = process.argv.slice(2);
try {
  exit(await dispatch(name, args));
} catch (err) {
  console.error(err instanceof Error ? (err.stack ?? err.message) : err);
  exit(1);
}
