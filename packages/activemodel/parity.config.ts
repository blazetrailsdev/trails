import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "activemodel", tsRoot: "packages/activemodel/lib", testRoot: "packages/activemodel/test/", privates: true }],
} satisfies PackageParityConfig;
