#!/usr/bin/env node
import { fork, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const PACKAGES = path.resolve(path.dirname(SELF), "../packages");
const MAX_JOBS = 4;

/** `[package, script]`, the longest first. */
export const STEPS = [
  ["actionpack", "build:templates"],
  ["trailties", "build:templates"],
  ["devise", "build:templates"],
  ["devise-i18n", "build:templates"],
  ["devise-invitable", "build:templates"],
  ["devise-security", "build:templates"],
  ["devise-webauthn", "build:templates"],
  ["paper-trail", "build:templates"],
  ["strong-migrations", "build:templates"],
  ["kaminari", "build:templates"],
  ["aasm", "build:templates"],
  ["inertia", "build:templates"],
  ["actiontext", "build:templates"],
  ["actionmailbox", "build:templates"],
  ["turbo", "build:templates"],
  ["lexxy", "build:templates"],
  ["letter-opener", "build:templates"],
  ["ember-cli-trails", "build:templates"],
  ["stimulus", "build:templates"],
  ["solid-queue", "build:templates"],
  ["solid-cable", "build:templates"],
  ["jbuilder", "build:templates"],
  ["solid-cache", "build:templates"],
  ["responders", "build:templates"],
  ["pundit", "build:templates"],
  ["flipper", "build:templates"],
  ["activestorage", "build:templates"],
  ["mail", "build:values"],
  ["mini-mime", "build:db"],
  ["tpm-key-attestation", "build:certificates"],
  ["android-key-attestation", "build:certificates"],
  ["omniauth-saml", "build:schemas"],
];

const COMPILER = "<trails-tsc runtime>";
const VIEWS = ["tsconfig.tsbuildinfo", COMPILER];

/**
 * What each step reads and writes, relative to its package. A step is skipped
 * when the content hash of its script, `inputs` and `outputs` is the one its
 * last successful run stored, so a missing or changed output reruns it too. A
 * step that runs `trails-tsc-views` also reads the declarations its views
 * type-check against, which its package's `tsconfig.tsbuildinfo` tracks, and
 * the compiler: every built `.js` and `.json` of trails-tsc and the workspace
 * peer dependencies (actionview does the view compiling) and of the workspace
 * packages those depend on, less the files a template step writes there.
 */
export const IO = {
  "actionpack build:templates": {
    inputs: [
      "lib/action-dispatch/journey/visualizer",
      "lib/action-dispatch/middleware/templates",
      ...VIEWS,
    ],
    outputs: [
      "dist/action-dispatch/journey/visualizer",
      "dist/action-dispatch/middleware/templates",
    ],
  },
  "trailties build:templates": {
    inputs: ["lib/generators", "lib/commands", "lib/templates", ...VIEWS],
    outputs: [
      "dist/generators",
      "dist/commands/credentials/USAGE",
      "dist/commands/credentials/USAGE.js",
      "dist/commands/encrypted/USAGE",
      "dist/commands/encrypted/USAGE.js",
      "dist/commands/gem-help/USAGE",
      "dist/commands/gem-help/USAGE.js",
      "dist/commands/help/USAGE",
      "dist/commands/help/USAGE.js",
      "dist/commands/runner/USAGE",
      "dist/commands/runner/USAGE.js",
      "dist/commands/test/USAGE",
      "dist/commands/test/USAGE.js",
      "dist/templates",
    ],
  },
  "devise build:templates": {
    inputs: ["app/views", "lib/generators", "lib/config/locales/en.ts", ...VIEWS],
    outputs: [".trails", "dist/generators", "dist/config/locales/en.ts"],
  },
  "devise-i18n build:templates": {
    inputs: ["app/views", "lib/rails/locales", ...VIEWS],
    outputs: [".trails", "dist/rails/locales"],
  },
  "devise-invitable build:templates": {
    inputs: ["app/views", "lib/generators", "lib/config/locales", ...VIEWS],
    outputs: [".trails", "dist/generators", "dist/config/locales"],
  },
  "devise-security build:templates": {
    inputs: ["app/views", "lib/generators", "lib/config/locales", ...VIEWS],
    outputs: [".trails", "dist/generators", "dist/config/locales"],
  },
  "devise-webauthn build:templates": {
    inputs: ["app/views", "app/assets", "lib/generators", "lib/config/locales", ...VIEWS],
    outputs: [".trails", "dist/generators", "dist/config/locales"],
  },
  "paper-trail build:templates": {
    inputs: ["lib/generators", ...VIEWS],
    outputs: ["dist/generators"],
  },
  "aasm build:templates": {
    inputs: ["lib/generators", ...VIEWS],
    outputs: ["dist/generators"],
  },
  "strong-migrations build:templates": {
    inputs: ["lib/generators", ...VIEWS],
    outputs: ["dist/generators"],
  },
  "inertia build:templates": {
    inputs: ["app/views", "lib/generators", ...VIEWS],
    outputs: [".trails", "dist/generators"],
  },
  "kaminari build:templates": {
    inputs: ["app/views", "lib/generators", ...VIEWS],
    outputs: [".trails", "dist/generators"],
  },
  "actiontext build:templates": {
    inputs: ["app/views", "lib/generators", "lib/trails/generators", ...VIEWS],
    outputs: [
      ".trails",
      "dist/generators/action-text/install/templates",
      "dist/trails/generators/test-unit/install/templates",
    ],
  },
  "actionmailbox build:templates": {
    inputs: ["app/views", "lib/trails/generators", ...VIEWS],
    outputs: [".trails", "dist/trails/generators"],
  },
  "turbo build:templates": {
    inputs: ["app/views", ...VIEWS],
    outputs: [".trails"],
  },
  "lexxy build:templates": {
    inputs: ["app/views", ...VIEWS],
    outputs: [".trails"],
  },
  "letter-opener build:templates": {
    inputs: ["app/views", "lib/templates", ...VIEWS],
    outputs: [".trails", "dist/templates"],
  },
  "ember-cli-trails build:templates": {
    inputs: ["app/views", "lib/generators", ...VIEWS],
    outputs: [".trails", "dist/generators"],
  },
  "stimulus build:templates": {
    inputs: ["lib/install/app", "lib/generators", ...VIEWS],
    outputs: ["dist/install/app", "dist/generators"],
  },
  "solid-queue build:templates": {
    inputs: ["lib/generators/solid-queue", ...VIEWS],
    outputs: [
      "dist/generators/solid-queue/install/templates",
      "dist/generators/solid-queue/update/templates",
    ],
  },
  "solid-cable build:templates": {
    inputs: ["lib/generators/solid-cable", ...VIEWS],
    outputs: [
      "dist/generators/solid-cable/install/templates",
      "dist/generators/solid-cable/update/templates",
    ],
  },
  "jbuilder build:templates": {
    inputs: ["lib/generators", ...VIEWS],
    outputs: ["dist/generators"],
  },
  "solid-cache build:templates": {
    inputs: ["lib/generators/solid-cache/install/templates", ...VIEWS],
    outputs: ["dist/generators/solid-cache/install/templates"],
  },
  "responders build:templates": {
    inputs: ["lib/generators", "lib/responders/locales/en.ts", ...VIEWS],
    outputs: ["dist/generators", "dist/responders/locales/en.ts"],
  },
  "pundit build:templates": {
    inputs: ["lib/generators", ...VIEWS],
    outputs: ["dist/generators"],
  },
  "flipper build:templates": {
    inputs: ["lib/generators", "lib/ui/public", ...VIEWS],
    outputs: ["dist/generators", "dist/ui/public"],
  },
  "activestorage build:templates": { inputs: ["lib/image-magick"], outputs: ["dist/image-magick"] },
  "mail build:values": {
    inputs: ["lib/values/unicode_tables.dat"],
    outputs: ["dist/values/unicode_tables.dat"],
  },
  "mini-mime build:db": { inputs: ["lib/db"], outputs: ["dist/db"] },
  "tpm-key-attestation build:certificates": {
    inputs: ["lib/certificates"],
    outputs: ["dist/certificates"],
  },
  "android-key-attestation build:certificates": {
    inputs: ["lib/google-hardware-attestation-root.pem"],
    outputs: ["dist/google-hardware-attestation-root.pem"],
  },
  "omniauth-saml build:schemas": {
    inputs: ["lib/ruby-saml/schemas"],
    outputs: ["dist/ruby-saml/schemas"],
  },
};

const STEP_OUTPUTS = new Set(
  Object.entries(IO).flatMap(([step, { outputs }]) =>
    outputs.map((out) => `${step.split(" ")[0]}/${out}`),
  ),
);

const STAMPS = path.resolve(PACKAGES, "../node_modules/.cache/build-templates");

async function hashInto(hash, root, rel, packages, memo) {
  if (rel === COMPILER) {
    hash.update(await compilerHash(packages, memo));
    return;
  }
  const file = path.join(root, rel);
  let info;
  try {
    info = await stat(file);
  } catch {
    hash.update(`missing ${rel}\0`);
    return;
  }
  if (root === packages && STEP_OUTPUTS.has(rel)) return;
  if (info.isDirectory()) {
    for (const name of (await readdir(file)).sort())
      await hashInto(hash, root, `${rel}/${name}`, packages, memo);
  } else if (root !== packages || /\.(m?js|json)$/.test(rel)) {
    hash
      .update(`${rel}\0`)
      .update(await readFile(file))
      .update("\0");
  }
}

function compilerHash(packages, memo) {
  if (!memo.has(packages))
    memo.set(
      packages,
      compilerClosure(packages).then(async (dirs) => {
        const hash = createHash("sha256");
        for (const dir of dirs) await hashInto(hash, packages, `${dir}/dist`, packages, memo);
        return hash.digest("hex");
      }),
    );
  return memo.get(packages);
}

/** trails-tsc, its peer dependencies, and the workspace packages they depend on, as package directories. */
async function compilerClosure(packages) {
  const dirOf = new Map();
  for (const dir of await readdir(packages)) {
    const manifest = await readFile(path.join(packages, dir, "package.json"), "utf8").catch(
      () => null,
    );
    if (manifest !== null) dirOf.set(JSON.parse(manifest).name, dir);
  }
  const seen = new Set();
  const todo = ["trails-tsc"];
  for (let dir = todo.pop(); dir !== undefined; dir = todo.pop()) {
    if (seen.has(dir)) continue;
    seen.add(dir);
    const manifest = await readFile(path.join(packages, dir, "package.json"), "utf8").catch(
      () => "{}",
    );
    const { dependencies = {}, peerDependencies = {} } = JSON.parse(manifest);
    const peers = dir === "trails-tsc" ? Object.keys(peerDependencies) : [];
    for (const name of [...Object.keys(dependencies), ...peers])
      if (dirOf.has(name)) todo.push(dirOf.get(name));
  }
  return [...seen].sort();
}

/**
 * The content hash of a step's script, declared inputs and declared outputs,
 * or null when one of its outputs is missing.
 *
 * @param {string[]} step
 * @param {string} [packages]
 */
export async function stepHash(
  [name, script],
  packages = PACKAGES,
  memo = new Map(),
  io = IO[`${name} ${script}`],
) {
  const cwd = path.join(packages, name);
  const manifest = JSON.parse(await readFile(path.join(cwd, "package.json"), "utf8"));
  for (const out of io.outputs) {
    try {
      await stat(path.join(cwd, out));
    } catch {
      return null;
    }
  }
  const hash = createHash("sha256").update(`${manifest.scripts[script]}\0`);
  for (const rel of io.inputs) await hashInto(hash, cwd, rel, packages, memo);
  hash.update("outputs\0");
  for (const rel of io.outputs) await hashInto(hash, cwd, rel, packages, memo);
  return hash.digest("hex");
}

/**
 * Runs `fn(waited)` as the only holder of `file` on this machine. SQLite takes
 * the lock from the kernel, which drops it when the holder exits or is killed,
 * so no stale lock outlives a build.
 *
 * @template T
 * @param {string} file
 * @param {(waited: boolean) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withLock(file, fn) {
  await mkdir(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file, { timeout: 0 });
  try {
    let waited = false;
    for (;;) {
      try {
        db.exec("BEGIN EXCLUSIVE");
        break;
      } catch (error) {
        if (error?.errcode !== 5) throw error;
        waited = true;
        await sleep(100);
      }
    }
    return await fn(waited);
  } finally {
    db.close();
  }
}

/**
 * Runs `run(step)` unless its script, inputs and outputs are unchanged since
 * its last success. A failed run drops the stamp, so the next build retries it.
 * Two builds of one checkout take turns at a step, whose script removes its
 * outputs before it writes them: the second finds the first's work done.
 *
 * @param {string[]} step
 * @param {(step: string[]) => Promise<number>} run
 */
export async function runCached(
  step,
  run,
  { packages = PACKAGES, stamps = STAMPS, log = console.log, memo = new Map(), io } = {},
) {
  const stamp = path.join(stamps, step.join("-").replace(/[/:]/g, "-"));
  return withLock(`${stamp}.lock`, async (waited) => {
    const before = await stepHash(step, packages, waited ? new Map() : memo, io);
    if (before !== null && (await readFile(stamp, "utf8").catch(() => null)) === before) {
      log(`${step.join(" ")}: unchanged`);
      return 0;
    }
    await rm(stamp, { force: true });
    const code = await run(step);
    if (code !== 0) return code;
    const after = await stepHash(step, packages, new Map(), io);
    if (after !== null) {
      await mkdir(stamps, { recursive: true });
      await writeFile(stamp, after);
    }
    return 0;
  });
}

function shell(command, cwd) {
  return new Promise((resolve) => {
    const bin = path.join(cwd, "node_modules/.bin");
    const child = spawn(command, {
      cwd,
      shell: true,
      stdio: ["ignore", "inherit", "inherit"],
      env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
    });
    child.on("error", () => resolve(1));
    child.on("close", (code) => resolve(code ?? 1));
  });
}

/**
 * Runs, after `tsc --build`, each package's script that puts templates and data
 * files in its `dist/`. No package's script reads a file another one writes, so
 * the packages go to a few worker processes, the longest first.
 *
 * Most of a `trails-tsc-views` run is start-up: loading the compiler, and
 * parsing the declaration files every view imports. So a worker runs the script
 * from the package's manifest command by command, and runs `trails-tsc-views`
 * itself, keeping both between packages. `pnpm -C packages/<name> <script>`
 * does the same work alone.
 *
 * This runs `script` as a shell would run its `&&` list.
 *
 * @param {string} script
 * @param {(command: string) => Promise<number>} sh
 * @param {(argv: string[]) => Promise<number>} views `trails-tsc-views`, in this process
 * @returns {Promise<number>} the first non-zero exit code, or 0
 */
export async function runScript(script, sh, views) {
  for (const command of script.split(" && ")) {
    const [bin, ...argv] = command.split(" ");
    const code = bin === "trails-tsc-views" ? await views(argv) : await sh(command);
    if (code !== 0) return code;
  }
  return 0;
}

/**
 * Gives each step to the next free worker.
 *
 * @param {string[][]} steps
 * @param {{ run(step: string[]): Promise<number> }[]} workers
 * @returns {Promise<string[]>} the failed steps, as `<package> <script>`
 */
export async function runSteps(steps, workers, log = console.log) {
  const queue = [...steps];
  const failed = [];
  await Promise.all(
    workers.map(async (worker) => {
      for (let step = queue.shift(); step; step = queue.shift()) {
        const start = performance.now();
        const code = await worker.run(step);
        log(`${step.join(" ")}: ${((performance.now() - start) / 1000).toFixed(1)}s`);
        if (code !== 0) failed.push(step.join(" "));
      }
    }),
  );
  return failed;
}

/**
 * A child process that runs one step at a time. A child that exits during a
 * step fails that step alone: the next one gets a new child.
 *
 * @param {string} [file] the module the child runs
 */
export function startWorker(file = SELF) {
  let child = null;
  return {
    run: (step) =>
      new Promise((resolve) => {
        child ??= fork(file, ["--worker"]);
        const current = child;
        const exited = (code, signal) => {
          console.error(`${step.join(" ")}: its worker exited with ${signal ?? code}`);
          child = null;
          resolve(1);
        };
        current.once("exit", exited);
        current.once("message", (code) => {
          current.off("exit", exited);
          resolve(code);
        });
        current.send(step, () => {});
      }),
    stop: () => child?.connected && child.disconnect(),
  };
}

async function runStep([name, script], sourceFiles) {
  const cwd = path.join(PACKAGES, name);
  const manifest = JSON.parse(await readFile(path.join(cwd, "package.json"), "utf8"));
  process.chdir(cwd);
  return runScript(
    manifest.scripts[script],
    (command) => shell(command, cwd),
    async (argv) => {
      const { runCli } = await import("../packages/trails-tsc/dist/cli.js");
      return runCli(argv, { sourceFiles });
    },
  );
}

if (process.argv[1] === SELF) {
  if (process.argv[2] === "--worker") {
    const sourceFiles = new Map();
    process.on("disconnect", () => process.exit());
    process.on("message", (step) => {
      runStep(step, sourceFiles)
        .catch((error) => (console.error(error), 1))
        .then((code) => process.send(code));
    });
  } else {
    const start = performance.now();
    const jobs = Math.min(MAX_JOBS, availableParallelism());
    const memo = new Map();
    const workers = Array.from({ length: jobs }, () => {
      const worker = startWorker();
      return { run: (step) => runCached(step, worker.run, { memo }), stop: worker.stop };
    });
    const failed = await runSteps(STEPS, workers);
    for (const worker of workers) worker.stop();
    console.log(`template steps: ${((performance.now() - start) / 1000).toFixed(1)}s`);
    for (const step of failed) console.error(`build failed: packages/${step}`);
    if (failed.length > 0) process.exitCode = 1;
  }
}
