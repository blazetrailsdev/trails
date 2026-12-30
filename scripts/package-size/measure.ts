/**
 * Package-size and bundle-size budget gate (RFC 0100,
 * `package-size-budget-ci-gate`).
 *
 * For each audited package it measures `npm pack --dry-run --json`'s tarball
 * `size`, `unpackedSize` and `entryCount`; for activerecord it also bundles
 * `import { Base } from "@blazetrails/activerecord"` with esbuild
 * (`--bundle --minify --splitting`) and records the minified and gzipped bytes,
 * summed over the output chunks that load with the entry: those it statically
 * reaches, and those a top-level `await import()` in one of their modules names.
 * A chunk only an `import()` inside a function reaches is loaded on demand, so it
 * does not count. A database driver among the chunks that load fails the build,
 * whatever its size.
 *
 * Each number is compared against `baseline.json`. The gate is only-shrink
 * within `TOLERANCE`: a number above `baseline * (1 + TOLERANCE)` fails. Growth
 * is a reviewed hand edit of that one row, with a one-line `reason`; there is no
 * reseed. `--tighten` lowers every row to a measured number below it and never
 * raises one. Needs `pnpm build` first; it reuses `dist`.
 */
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { build, type Metafile } from "esbuild";
import * as ts from "typescript/ast";
import { parseSource } from "../../packages/parity/lib/parse-source.js";
import { AUDITED_PACKAGES, REPO_ROOT } from "./side-effects.js";

const BASELINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "baseline.json");
export const TOLERANCE = 0.01;

export type Metrics = Record<string, number>;
interface Row {
  value: number;
  reason?: string;
}
type Baseline = Record<string, Record<string, Row>>;

async function packMetrics(pkg: string): Promise<Metrics> {
  const { stdout } = await promisify(execFile)("npm", ["pack", "--dry-run", "--json"], {
    cwd: path.join(REPO_ROOT, "packages", pkg),
    maxBuffer: 256 * 1024 * 1024,
  });
  const [info] = JSON.parse(stdout) as {
    size: number;
    unpackedSize: number;
    entryCount: number;
  }[];
  return { tarball: info.size, unpacked: info.unpackedSize, entries: info.entryCount };
}

const DRIVERS = /(?:^|\/)node_modules\/(pg|mysql2|better-sqlite3|libsql)\//;

function topLevelImports(source: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node)) return;
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      ts.isStringLiteralLikeNode(node.arguments[0])
    ) {
      found.push(node.arguments[0].text);
    }
    node.forEachChild(visit);
  };
  visit(parseSource("module.js", source));
  return found;
}

async function loadedChunks({ inputs, outputs }: Metafile): Promise<Set<string>> {
  const files = Object.keys(outputs);
  const loaded = new Set(files.filter((file) => outputs[file].entryPoint === "<stdin>"));
  if (loaded.size !== 1) throw new Error(`expected one stdin entry chunk, found ${loaded.size}`);
  for (const file of loaded) {
    for (const { path: chunk, kind, external } of outputs[file].imports) {
      if (kind !== "dynamic-import" && !external) loaded.add(chunk);
    }
    for (const input of Object.keys(outputs[file].inputs)) {
      const driver = DRIVERS.exec(input);
      if (driver) throw new Error(`Base loads the "${driver[1]}" driver (${input})`);
      const dynamic = (inputs[input]?.imports ?? []).filter(
        (i) => i.kind === "dynamic-import" && !i.external,
      );
      if (dynamic.length === 0) continue;
      const eager = topLevelImports(await readFile(path.join(REPO_ROOT, input), "utf8"));
      for (const { path: target, original } of dynamic) {
        if (!eager.includes(original!)) continue;
        const chunk = files.find((name) => outputs[name].entryPoint === target);
        if (!chunk) throw new Error(`no output chunk for ${target}, imported by ${input}`);
        loaded.add(chunk);
      }
    }
  }
  return loaded;
}

/** The minified output chunks that load with a module of `contents` in `resolveDir`. */
export async function bundleLoaded(contents: string, resolveDir: string): Promise<Uint8Array[]> {
  const result = await build({
    stdin: { contents, resolveDir, loader: "js" },
    absWorkingDir: REPO_ROOT,
    outdir: "out",
    bundle: true,
    minify: true,
    splitting: true,
    platform: "node",
    format: "esm",
    write: false,
    metafile: true,
    logLevel: "silent",
  });
  const loaded = await loadedChunks(result.metafile);
  return result.outputFiles
    .filter((file) => loaded.has(path.relative(REPO_ROOT, file.path).replaceAll("\\", "/")))
    .map((file) => file.contents);
}

async function measureAll(): Promise<Record<string, Metrics>> {
  const measured: Record<string, Metrics> = {};
  for (const pkg of AUDITED_PACKAGES) measured[pkg] = await packMetrics(pkg);
  const chunks = await bundleLoaded(
    'import { Base } from "@blazetrails/activerecord";\nconsole.log(Base);\n',
    path.join(REPO_ROOT, "packages", "activerecord"),
  );
  measured["bundle:Base"] = {
    minified: chunks.reduce((sum, code) => sum + code.byteLength, 0),
    gzip: chunks.reduce((sum, code) => sum + gzipSync(code).byteLength, 0),
  };
  return measured;
}

export function compare(baseline: Baseline, measured: Record<string, Metrics>): string[] {
  const failures: string[] = [];
  for (const [unit, metrics] of Object.entries(measured)) {
    for (const [metric, value] of Object.entries(metrics)) {
      const row = baseline[unit]?.[metric];
      if (!row) {
        failures.push(`${unit} ${metric}: no baseline row (measured ${value})`);
      } else if (value > Math.ceil(row.value * (1 + TOLERANCE))) {
        failures.push(`${unit} ${metric}: ${value} > baseline ${row.value} (+${TOLERANCE * 100}%)`);
      }
    }
  }
  return failures;
}

async function main(): Promise<void> {
  const started = Date.now();
  const baseline = JSON.parse(await readFile(BASELINE, "utf8")) as Baseline;
  const measured = await measureAll();
  for (const [unit, metrics] of Object.entries(measured)) {
    console.log(`${unit}: ${JSON.stringify(metrics)}`);
  }
  if (process.argv.includes("--tighten")) {
    for (const [unit, metrics] of Object.entries(measured)) {
      for (const [metric, value] of Object.entries(metrics)) {
        const row = baseline[unit]?.[metric];
        if (row && value < row.value) baseline[unit][metric] = { value };
      }
    }
    await writeFile(BASELINE, `${JSON.stringify(baseline, null, 2)}\n`);
  }
  const failures = compare(baseline, measured);
  console.log(`measured in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  if (failures.length > 0) {
    console.error(failures.join("\n"));
    console.error(
      "Shrink the package, or hand-edit that row of scripts/package-size/baseline.json with a one-line reason.",
    );
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e: unknown) => {
    console.error(e);
    process.exit(1);
  });
}
