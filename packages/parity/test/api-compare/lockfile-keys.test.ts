import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lockfileKeys, resolutionShape } from "@blazetrails/parity/shared-cache";
import { declarationHashes, loadingCache } from "../../lib/api-compare/consulted-declarations.js";
import {
  currentInputs,
  entryInputs,
  extractPackage,
  loadedProgram,
  packageProgram,
  type ConfigRoot,
  type EntryInputs,
} from "../../lib/api-compare/extract-ts-api.js";
import { TRAILS_CONVENTIONS } from "../../lib/conventions.js";

const PACKAGES = ["app", "dep", "lone"];

const DEP_IMPORTER = [
  "  packages/dep:",
  "    dependencies:",
  "      vendored:",
  "        specifier: '*'",
  "        version: 1.0.0",
].join("\n");

const FILES = {
  "packages/app/lib/app.ts": [
    'import { makeHandler } from "@blazetrails/dep";',
    "export const run = makeHandler();",
  ].join("\n"),
  "packages/dep/package.json": '{ "name": "@blazetrails/dep", "types": "dist/index.d.ts" }',
  "packages/dep/lib/index.ts": 'export { makeHandler } from "vendored";',
  "packages/dep/dist/index.d.ts": 'export { makeHandler } from "vendored";',
  "packages/fork/package.json": '{ "name": "@blazetrails/dep", "types": "dist/index.d.ts" }',
  "packages/fork/dist/index.d.ts": "export declare const makeHandler: () => string;",
  "packages/lone/lib/lone.ts": [
    'import { makeHandler } from "vendored";',
    "export const run = makeHandler();",
  ].join("\n"),
  "pnpm-lock.yaml": [
    "lockfileVersion: '9.0'",
    "",
    "importers:",
    "",
    "  .: {}",
    "",
    "  packages/app:",
    "    dependencies:",
    "      '@blazetrails/dep':",
    "        specifier: workspace:*",
    "        version: link:../dep",
    "",
    DEP_IMPORTER,
    "",
    "  packages/lone:",
    "    dependencies:",
    "      vendored:",
    "        specifier: '*'",
    "        version: 1.0.0",
    "",
    "packages:",
    "",
    "  vendored@1.0.0:",
    "    resolution: {integrity: sha512-one}",
    "",
    "  vendored@2.0.0:",
    "    resolution: {integrity: sha512-two}",
    "",
  ].join("\n"),
};

const stored = (version: string) =>
  `node_modules/.pnpm/vendored@${version}/node_modules/vendored/index.d.ts`;

describe("a cached extraction and the lockfile", () => {
  let root: string;
  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "lockfile-")));
    for (const [rel, text] of Object.entries(FILES)) write(rel, text);
    for (const pkg of PACKAGES)
      write(
        `packages/${pkg}/tsconfig.json`,
        '{ "compilerOptions": { "lib": ["es5"], "types": [] } }',
      );
    write(stored("1.0.0"), "export declare function makeHandler(): () => void;");
    write(stored("2.0.0"), "export declare function makeHandler(): number;");
    link("packages/app/node_modules/@blazetrails/dep", "packages/dep");
    link("packages/dep/node_modules/vendored", path.dirname(stored("1.0.0")));
    link("packages/lone/node_modules/vendored", path.dirname(stored("1.0.0")));
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  function write(rel: string, text: string): void {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  }

  function link(rel: string, target: string): void {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.rmSync(full, { force: true });
    fs.symlinkSync(path.relative(path.dirname(full), path.join(root, target)), full);
  }

  function editLockfile(from: string, to: string): void {
    const text = fs.readFileSync(path.join(root, "pnpm-lock.yaml"), "utf-8");
    expect(text.split(from)).toHaveLength(2);
    write("pnpm-lock.yaml", text.replace(from, to));
  }

  const srcDir = (pkg: string) => path.join(root, "packages", pkg, "lib");
  const config = () =>
    ({
      root,
      packages: PACKAGES.map((name) => ({ name, tsRoot: `packages/${name}/lib` })),
      conventions: TRAILS_CONVENTIONS,
    }) as unknown as ConfigRoot;
  const extract = (pkg: string) => extractPackage(pkg, srcDir(pkg), undefined, config());
  const own = (pkg: string) =>
    new Set(fs.readdirSync(srcDir(pkg)).map((file) => `packages/${pkg}/lib/${file}`));

  async function cache() {
    const shape = await resolutionShape(path.join(root, "packages"));
    const lockfile = await lockfileKeys(root);
    const hashes = declarationHashes();
    return Promise.all(
      PACKAGES.map(async (pkg) => {
        const output = extract(pkg);
        const recorded = await entryInputs(output, root, pkg, own(pkg), shape, lockfile, hashes);
        return { pkg, key: lockfile.entryKey(pkg), extracted: output.package, recorded };
      }),
    );
  }

  async function served(entries: Awaited<ReturnType<typeof cache>>): Promise<string[]> {
    const shape = await resolutionShape(path.join(root, "packages"));
    const lockfile = await lockfileKeys(root);
    const hashes = declarationHashes();
    const current = (pkg: string, recorded: EntryInputs) =>
      currentInputs(recorded, root, pkg, own(pkg), shape, lockfile, hashes, async () => {
        const options = { config: config(), loading: loadingCache() };
        return loadedProgram(packageProgram(pkg, srcDir(pkg), options).program, root);
      });
    const names: string[] = [];
    for (const { pkg, key, extracted, recorded } of entries) {
      if (key !== lockfile.entryKey(pkg) || (await current(pkg, recorded)) === null) continue;
      expect(extract(pkg).package).toEqual(extracted);
      names.push(pkg);
    }
    return names;
  }

  it("serves every entry while the lockfile stands", async () => {
    expect(await served(await cache())).toEqual(PACKAGES);
  });

  it("extracts only the importer whose link: line changed, which nothing reaches", async () => {
    const entries = await cache();
    editLockfile("link:../dep", "link:../fork");
    link("packages/app/node_modules/@blazetrails/dep", "packages/fork");
    expect(await served(entries)).toEqual(["dep", "lone"]);
    expect(extract("app").package).not.toEqual(entries[0].extracted);
  });

  it("extracts the importer whose third-party version changed and what reaches it", async () => {
    const entries = await cache();
    editLockfile(DEP_IMPORTER, DEP_IMPORTER.replace("1.0.0", "2.0.0"));
    link("packages/dep/node_modules/vendored", path.dirname(stored("2.0.0")));
    expect(await served(entries)).toEqual(["lone"]);
    expect(extract("app").package).not.toEqual(entries[0].extracted);
  });

  it("extracts every package when a packages: entry changed", async () => {
    const entries = await cache();
    editLockfile("sha512-one", "sha512-three");
    expect(await served(entries)).toEqual([]);
  });

  it("extracts every package when the root importer changed", async () => {
    const entries = await cache();
    editLockfile("  .: {}", "  .:\n    dependencies: {}");
    expect(await served(entries)).toEqual([]);
  });

  it("serves every entry after a package nothing reaches is added", async () => {
    const entries = await cache();
    editLockfile("\npackages:\n", "\n  packages/zeta: {}\n\npackages:\n");
    link("node_modules/.pnpm/node_modules/@blazetrails/zeta", "packages/zeta");
    expect(await served(entries)).toEqual(PACKAGES);
  });

  it("extracts every package when pnpm hoists another version", async () => {
    link("node_modules/.pnpm/node_modules/vendored", path.dirname(stored("1.0.0")));
    const entries = await cache();
    link("node_modules/.pnpm/node_modules/vendored", path.dirname(stored("2.0.0")));
    expect(await served(entries)).toEqual([]);
  });
});
