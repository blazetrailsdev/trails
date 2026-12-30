/**
 * The keys of the Ruby extractions' shared cache: one entry per compared package,
 * in the directory `shared-cache.ts` resolves. `extraction-cache.rb` reads and
 * writes the entries, never one that names a path of its own checkout: an extraction
 * is given no path outside it. An entry records what only its extraction knows it read, the
 * Ruby version and other sources' pins, and is served while those still hold.
 */
import { readFile, utimes } from "fs/promises";
import * as path from "path";
import { libPathsFromConfig } from "./config.js";
import { ROOT_DIR, parityConfig } from "./root.js";
import { entryPath, hashParts, sharedCacheDir } from "./shared-cache.js";
import {
  VENDOR_DIR,
  libEntryFilesManifest,
  libExtraPathsManifest,
  testExtraPathsManifest,
  testPathsManifest,
} from "./vendored.js";

export const description = "keep this checkout's Ruby extraction entries from the next cache prune";

const EXTRACTIONS = {
  "rails-api": {
    script: "api-compare/extract-ruby-api.rb",
    force: "API_COMPARE_FORCE",
    paths: (): ExtractionPaths => ({
      dirs: libPathsFromConfig(parityConfig, ROOT_DIR),
      entryFiles: libEntryFilesManifest(),
      extraPaths: libExtraPathsManifest(),
    }),
  },
  "rails-tests": {
    script: "test-compare/extract-ruby-tests.rb",
    force: "TEST_COMPARE_FORCE",
    paths: (): ExtractionPaths => ({
      dirs: testPathsManifest(),
      extraPaths: testExtraPathsManifest(),
    }),
  },
};

/** The paths `parity.config.ts` gives each package's extraction. */
export interface ExtractionPaths {
  dirs: Readonly<Record<string, string>>;
  entryFiles?: Readonly<Record<string, string>>;
  extraPaths: Readonly<Record<string, readonly string[]>>;
}

/**
 * Each package's entry name: the extractor, the package's paths, the pins of the
 * sources they are in, and the files under its directory that another package
 * extracts. A package with a path outside the locked sources has none.
 */
export function extractionEntries(
  extraction: keyof typeof EXTRACTIONS,
  { dirs, entryFiles = {}, extraPaths }: ExtractionPaths,
  extractor: readonly string[],
  lock: { sources: Readonly<Record<string, unknown>> },
  vendorDir: string = VENDOR_DIR,
): Record<string, { name: string; key: string }> {
  const prefix = vendorDir + path.sep;
  const relative = (file: string) => (file.startsWith(prefix) ? file.slice(prefix.length) : file);
  const hosted = Object.values(extraPaths)
    .flat()
    .filter((file) => file.endsWith(".rb"))
    .map((file) => path.normalize(file));
  const entries: Record<string, { name: string; key: string }> = {};
  for (const [pkg, dir] of Object.entries(dirs)) {
    const files = [dir, ...(entryFiles[pkg] ? [entryFiles[pkg]] : []), ...(extraPaths[pkg] ?? [])];
    const sources = [...new Set(files.map((file) => relative(file).split(path.sep)[0]))];
    if (!sources.every((source) => Object.hasOwn(lock.sources, source))) continue;
    const reads = {
      dir: relative(dir),
      entryFile: entryFiles[pkg] === undefined ? null : relative(entryFiles[pkg]),
      extraPaths: (extraPaths[pkg] ?? []).map(relative),
      hosted: hosted.filter((file) => file.startsWith(dir + path.sep)).map(relative),
      pins: sources.map((source) => [source, lock.sources[source]]),
    };
    const key = hashParts([...extractor, JSON.stringify(reads)]);
    entries[pkg] = { name: `${extraction}-${pkg}`, key };
  }
  return entries;
}

/**
 * The `EXTRACTION_CACHE_JSON` of an extraction over this checkout, or nothing
 * where there is no shared cache or the extraction's `*_COMPARE_FORCE` is `1`.
 */
export async function extractionCacheEnv(
  extraction: keyof typeof EXTRACTIONS,
): Promise<Record<string, string>> {
  const { script, force, paths } = EXTRACTIONS[extraction];
  if (process.env[force] === "1") return {};
  const dir = await sharedCacheDir(ROOT_DIR, process.env.PARITY_CACHE_DIR);
  const lock = await readFile(path.join(VENDOR_DIR, "sources.lock.json"), "utf8").catch(() => null);
  if (dir === null || lock === null) return {};
  const extractor = await Promise.all(
    [script, "extraction-cache.rb"].map((f) => readFile(path.join(import.meta.dirname, f), "utf8")),
  );
  const entries = Object.entries(
    extractionEntries(extraction, paths(), extractor, JSON.parse(lock)),
  );
  return {
    EXTRACTION_CACHE_JSON: JSON.stringify({
      root: ROOT_DIR,
      entries: Object.fromEntries(
        entries.map(([pkg, { name, key }]) => [pkg, entryPath(dir, name, key)]),
      ),
    }),
  };
}

/** Marks each entry this checkout reads as just read, so that a prune by age keeps it. */
export async function main(): Promise<void> {
  for (const extraction of ["rails-api", "rails-tests"] as const) {
    const { EXTRACTION_CACHE_JSON: json = '{"entries":{}}' } = await extractionCacheEnv(extraction);
    const { entries } = JSON.parse(json) as { entries: Record<string, string> };
    const now = new Date();
    await Promise.all(Object.values(entries).map((file) => utimes(file, now, now).catch(() => {})));
  }
}
