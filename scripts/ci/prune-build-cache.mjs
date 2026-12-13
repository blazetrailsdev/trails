#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../packages");
const OUT_DIRS = ["dist", "dist-test"];
const SOURCE_RE = /\.([cm]?)tsx?$/;

/** The files `tsc` emits for `source`, a path relative to its `rootDir`. */
function outputsOf(source, outDir, declarationDir) {
  const kind = source.match(SOURCE_RE)?.[1];
  if (kind === undefined) return [path.join(outDir, source)];
  const stem = source.replace(SOURCE_RE, "");
  const js = path.join(outDir, `${stem}.${kind}js`);
  const dts = path.join(declarationDir, `${stem}.d.${kind}ts`);
  return [js, `${js}.map`, dts, `${dts}.map`];
}

function filesUnder(dir, options = {}) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true, ...options })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

/**
 * Removes each file of a restored build whose source is gone. `tsc --build`
 * recompiles a changed source but never deletes the output of a deleted or
 * renamed one, so an import of it would still resolve. The restored buildinfo
 * lists the sources the restored outputs came from; a file that no source still
 * on disk accounts for is removed. That includes the templates and data files
 * copied into `dist/`, which `pnpm build` copies again.
 *
 * @param {string} packageDir
 * @returns {string[]} the removed paths
 */
export function pruneBuild(packageDir) {
  const outputs = OUT_DIRS.flatMap((dir) =>
    filesUnder(path.join(packageDir, dir), { recursive: true }),
  );
  const isBuildinfo = (file) => file.endsWith(".tsbuildinfo");
  const kept = new Set();
  for (const buildinfo of [...filesUnder(packageDir), ...outputs].filter(isBuildinfo)) {
    const from = path.dirname(buildinfo);
    const { fileNames, options } = JSON.parse(readFileSync(buildinfo, "utf8"));
    const rootDir = path.resolve(from, options.rootDir);
    const outDir = path.resolve(from, options.outDir);
    const declarationDir = path.resolve(from, options.declarationDir ?? options.outDir);
    for (const fileName of fileNames) {
      const source = path.resolve(from, fileName);
      if (!source.startsWith(rootDir + path.sep) || !existsSync(source)) continue;
      const relative = path.relative(rootDir, source);
      for (const output of outputsOf(relative, outDir, declarationDir)) kept.add(output);
    }
  }
  const removed = outputs.filter((file) => !isBuildinfo(file) && !kept.has(file));
  for (const file of removed) rmSync(file);
  return removed;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const start = performance.now();
  const removed = readdirSync(PACKAGES).flatMap((dir) => pruneBuild(path.join(PACKAGES, dir)));
  const ms = Math.round(performance.now() - start);
  console.log(`pruned ${removed.length} restored files with no source on disk in ${ms}ms`);
}
