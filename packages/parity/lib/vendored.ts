/**
 * The sources of the `parity.config.ts` nearest this module, and the paths of
 * their clones under the `vendor/` beside it.
 */
import { dirname, join } from "node:path";

import { findParityConfig, importParityConfig } from "./config.js";
import { vendoredTree } from "./vendored-sources.js";

const configFile = await findParityConfig(import.meta.dirname);
if (configFile === null)
  throw new Error(`no parity.config.ts found at or above ${import.meta.dirname}`);

export const SOURCES = (await importParityConfig(configFile)).sources;

/** The absolute `vendor/` directory every source's clone root hangs off. */
export const VENDOR_DIR = join(dirname(configFile), "vendor");

export const {
  sourceRoot,
  resolvePath,
  resolveSourcePath,
  targetLibPaths,
  vendoredRoot,
  apiComparePackages,
  libPathsManifest,
  libEntryFilesManifest,
  libExtraPathsManifest,
  testPathsManifest,
  testExtraPathsManifest,
} = vendoredTree(SOURCES, VENDOR_DIR);
