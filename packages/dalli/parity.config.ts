import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "dalli", version: "v5.5.0" }],
  units: [{ name: "dalli", tsRoot: "packages/dalli/lib", testRoot: "packages/dalli/test/", privates: true }],
} satisfies PackageParityConfig;
