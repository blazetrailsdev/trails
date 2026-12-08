import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "rake", tsRoot: "packages/rake/lib", testRoot: "packages/rake/test/", privates: true }],
} satisfies PackageParityConfig;
