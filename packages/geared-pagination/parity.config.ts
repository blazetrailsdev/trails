import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "geared-pagination", tsRoot: "packages/geared-pagination/lib", testRoot: "packages/geared-pagination/test/" }],
} satisfies PackageParityConfig;
