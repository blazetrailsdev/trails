/**
 * The sources of the `parity.config.ts` the command runs under, and the paths of
 * their clones under the `vendor/` beside it.
 */
import { join } from "node:path";

import { ROOT_DIR, parityConfig } from "./root.js";
import { vendoredTree } from "./vendored-sources.js";

export const SOURCES = parityConfig.sources;

/** The absolute `vendor/` directory every source's clone root hangs off. */
export const VENDOR_DIR = join(ROOT_DIR, "vendor");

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
