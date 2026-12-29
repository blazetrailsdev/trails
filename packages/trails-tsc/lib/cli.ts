#!/usr/bin/env node

import { stderr, stdout } from "@blazetrails/ruby-compat/process-adapter";
import { buildAutoload } from "./build-autoload.js";
import { buildTemplates } from "./build-templates.js";
import { buildViews, type BuildViewsOptions } from "./build-views.js";
import { buildOpenapi } from "./plugins/openapi.js";
import { watchViews, type WatchHandle } from "./watch-views.js";

const USAGE =
  "usage: trails-tsc-views <build|dev> [--cwd <dir>] [--views <dir>] [--out <dir>] [--in-place] [--check]\n" +
  "         --check reports the views' type errors and exits 1 when there are any\n" +
  "       trails-tsc-views build-templates <template|dir>...\n" +
  "       trails-tsc-views build-autoload [--cwd <dir>]\n" +
  "       trails-tsc-views openapi [--cwd <dir>] [--output <file>] [--check] [--client]\n" +
  "         --check compares against --output (default tmp/openapi.json, usually gitignored)\n" +
  "         --client also writes typed fetch helpers to app/javascript/api.generated.ts\n";

const VALUE_FLAGS = new Set(["--cwd", "--views", "--out"]);

export async function runCli(
  argv: readonly string[],
  shared: Pick<BuildViewsOptions, "sourceFiles"> = {},
): Promise<number> {
  const cmd = argv[0];
  if (cmd === undefined || cmd === "--help" || cmd === "-h") {
    process.stdout.write(USAGE);
    return 0;
  }
  if (cmd === "build-templates") {
    try {
      const built = await buildTemplates(argv.slice(1));
      process.stdout.write(
        `trails-tsc-views: built ${built.length} template${built.length === 1 ? "" : "s"}\n`,
      );
      return 0;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      process.stderr.write(`trails-tsc-views: ${msg}\n`);
      return 1;
    }
  }
  if (cmd === "build-autoload") {
    try {
      if (argv.length > 1 && (argv[1] !== "--cwd" || argv.length !== 3)) {
        stderr.write(USAGE);
        return 1;
      }
      const dirs = await buildAutoload(argv.length === 3 ? { cwd: argv[2] } : {});
      stdout.write(`trails-tsc-views: wrote ${dirs.length} autoload manifest(s)\n`);
      return 0;
    } catch (err) {
      stderr.write(`trails-tsc-views: ${err instanceof Error ? err.message : String(err)}\n`);
      return 1;
    }
  }
  if (cmd === "openapi") {
    try {
      const opts: { cwd: string; output?: string; check?: boolean; client?: boolean } = {
        cwd: ".",
      };
      for (let i = 1; i < argv.length; i++) {
        const flag = argv[i];
        if (flag === "--check") opts.check = true;
        else if (flag === "--client") opts.client = true;
        else if ((flag === "--cwd" || flag === "--output") && i + 1 < argv.length) {
          opts[flag === "--cwd" ? "cwd" : "output"] = argv[++i];
        } else {
          stderr.write(USAGE);
          return 1;
        }
      }
      const { output, warnings, changes } = await buildOpenapi(opts);
      for (const warning of warnings) stderr.write(`trails-tsc-views: ${warning}\n`);
      if (changes === undefined) {
        stdout.write(`trails-tsc-views: wrote ${output}\n`);
        return 0;
      }
      if (changes.length === 0) {
        stdout.write(`trails-tsc-views: ${output} is up to date\n`);
        return 0;
      }
      stderr.write(`trails-tsc-views: ${output} differs from the generated output:\n`);
      for (const change of changes) stderr.write(`  ${change}\n`);
      return 1;
    } catch (err) {
      stderr.write(`trails-tsc-views: ${err instanceof Error ? err.message : String(err)}\n`);
      return 1;
    }
  }
  if (cmd !== "build" && cmd !== "dev") {
    process.stderr.write(`trails-tsc-views: unknown command ${JSON.stringify(cmd)}\n${USAGE}`);
    return 1;
  }
  const opts: BuildViewsOptions = { ...shared };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--in-place") {
      opts.inPlace = true;
      continue;
    }
    if (a === "--check" && cmd === "build") {
      opts.check = true;
      continue;
    }
    if (VALUE_FLAGS.has(a)) {
      const v = argv[i + 1];
      if (v === undefined) {
        process.stderr.write(`trails-tsc-views: ${a} requires a value\n${USAGE}`);
        return 1;
      }
      if (a === "--cwd") opts.cwd = v;
      else if (a === "--views") opts.viewsDir = v;
      else opts.outDir = v;
      i++;
      continue;
    }
    process.stderr.write(`trails-tsc-views: unknown arg ${JSON.stringify(a)}\n${USAGE}`);
    return 1;
  }
  if (cmd === "build") {
    try {
      const { count, skipped, typeErrors } = await buildViews(opts);
      process.stdout.write(`trails-tsc-views: built ${count} view${count === 1 ? "" : "s"}\n`);
      for (const file of skipped) {
        process.stderr.write(
          `trails-tsc-views: skipped ${file} — no registered template handler for its extension\n`,
        );
      }
      for (const error of typeErrors) stderr.write(`${error}\n`);
      return typeErrors.length === 0 ? 0 : 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      process.stderr.write(`trails-tsc-views: ${msg}\n`);
      return 1;
    }
  }
  let initialErr: Error | null = null;
  let started = false;
  let handle: WatchHandle;
  try {
    handle = await watchViews({
      ...opts,
      onRebuild: ({ kind, trigger, result }) =>
        process.stdout.write(
          `trails-tsc-views: ${kind === "initial" ? "initial build" : `rebuilt (${trigger ?? "?"})`} — ${result.count} view${result.count === 1 ? "" : "s"}\n`,
        ),
      onError: (err, trigger) => {
        if (!started) initialErr = err;
        process.stderr.write(`trails-tsc-views: ${trigger ?? "build"}: ${err.message}\n`);
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`trails-tsc-views: ${msg}\n`);
    return 1;
  }
  started = true;
  if (initialErr !== null) {
    handle.close();
    return 1;
  }
  const stop = (): void => {
    handle.close();
    process.exit(0);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  return 0;
}

export async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const rc = await runCli(argv);
  if (argv[0] !== "dev") process.exit(rc);
  else if (rc !== 0) process.exit(rc);
}
