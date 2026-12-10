import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "dalli", tsRoot: "packages/dalli/lib", testRoot: "packages/dalli/test/", privates: true }],
} satisfies PackageParityConfig;
