import * as path from "path";
import * as fs from "fs";
import { globSync } from "tinyglobby";
import type { TestManifest, TestPackageInfo } from "@blazetrails/app-parity/test-compare/types";
import {
  LIB_TEST_MODULES,
  LINT_TEST_MODULES,
  REQUIRED_TEST_MODULES,
  collectRequiredTests,
  collectLibTests,
  extractTestsFromSource,
  type HelperMap,
} from "@blazetrails/app-parity/test-compare/extract-ts-core";
import { scopeOf } from "../api-compare/scope.js";
import { packageTestGlobs } from "../config.js";
import { ROOT_DIR, parityConfig } from "../root.js";
import { outputDir } from "../output-dir.js";

export { extractTestsFromSource } from "@blazetrails/app-parity/test-compare/extract-ts-core";

const OUTPUT_DIR = outputDir("test-compare");

export function getPackageTestFiles(): Record<string, string[]> {
  const result: Record<string, string[]> = {};

  for (const pkg of parityConfig.packages) {
    const globs = packageTestGlobs(pkg);
    if (globs.length === 0) continue;
    const files = globs.flatMap((glob) => globSync(glob, { cwd: ROOT_DIR }));
    for (const file of [...files]) {
      const source = fs.readFileSync(path.join(ROOT_DIR, file), "utf-8");
      for (const m of source.matchAll(
        /from "@blazetrails\/activesupport\/test\/cache\/behaviors\/([\w-]+)"/g,
      )) {
        const shared = `packages/activesupport/test/cache/behaviors/${m[1]}.ts`;
        if (pkg.name !== "activesupport" && !files.includes(shared)) files.push(shared);
      }
    }

    result[pkg.name] = files.sort();
  }

  return result;
}

function heldModules(modules: Readonly<Record<string, string>>): [string, string][] {
  return Object.entries(modules).filter(([, file]) =>
    fs.existsSync(path.join(ROOT_DIR, ...file.split("/").slice(0, 2))),
  );
}

/** `only` narrows the extraction to one package (CI's thor-only comparison). */
export async function main(only: string | null = null) {
  const manifest: TestManifest = {
    source: "typescript",
    generatedAt: new Date().toISOString(),
    packages: {},
  };

  const packageTestFiles = getPackageTestFiles();

  const libTests: HelperMap = new Map();
  for (const [namespace, file] of heldModules(LIB_TEST_MODULES)) {
    const content = await fs.promises.readFile(path.join(ROOT_DIR, file), "utf-8");
    for (const [name, defs] of collectLibTests(content, file, namespace)) libTests.set(name, defs);
  }
  const requiredTests: HelperMap = new Map();
  for (const [name, file] of heldModules(REQUIRED_TEST_MODULES)) {
    const content = await fs.promises.readFile(path.join(ROOT_DIR, file), "utf-8");
    for (const [n, defs] of collectRequiredTests(content, file, name)) requiredTests.set(n, defs);
  }

  for (const [pkg, files] of Object.entries(packageTestFiles)) {
    if (only !== null && pkg !== only) continue;
    const absoluteFiles = files.map((f) => path.join(ROOT_DIR, f));
    const packageTests: HelperMap = new Map(requiredTests);
    for (const [name, file] of heldModules(LINT_TEST_MODULES[pkg] ?? {})) {
      const content = await fs.promises.readFile(path.join(ROOT_DIR, file), "utf-8");
      for (const [n, defs] of collectRequiredTests(content, file, name)) packageTests.set(n, defs);
    }
    manifest.packages[pkg] = extractPackageTests(absoluteFiles, libTests, packageTests);
  }

  // Print summary
  console.log("TS Test Extraction Summary:");
  for (const [pkg, pkgInfo] of Object.entries(manifest.packages)) {
    const totalTests = pkgInfo.files.reduce((sum, f) => sum + f.testCases.length, 0);
    const gated = pkgInfo.files.reduce((s, f) => s + f.testCases.filter((t) => t.gate).length, 0);
    const suffix = gated > 0 ? ` (${gated} adapter/feature-gated)` : "";
    console.log(`  ${pkg}: ${pkgInfo.files.length} files, ${totalTests} tests${suffix}`);
  }

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }
  const outputPath = path.join(OUTPUT_DIR, "ts-tests.json");
  fs.writeFileSync(outputPath, JSON.stringify(manifest, null, 2));
  console.log(`\nWritten to ${outputPath}`);
}

function extractPackageTests(
  files: string[],
  libTests: HelperMap,
  requiredTests: HelperMap,
): TestPackageInfo {
  const pkgInfo: TestPackageInfo = {
    files: [],
    totalTests: 0,
  };

  for (const file of files) {
    const content = fs.readFileSync(file, "utf-8");
    pkgInfo.files.push(
      extractTestsFromSource(
        content,
        path.relative(ROOT_DIR, file),
        libTests,
        requiredTests,
        (relPath) => {
          const abs = path.join(ROOT_DIR, relPath);
          return fs.statSync(abs, { throwIfNoEntry: false })?.isFile()
            ? fs.readFileSync(abs, "utf-8")
            : null;
        },
      ),
    );
  }

  pkgInfo.totalTests = pkgInfo.files.reduce((sum, f) => sum + f.testCases.length, 0);
  return pkgInfo;
}

if (import.meta.main) void main(scopeOf(process.argv.slice(2)));
