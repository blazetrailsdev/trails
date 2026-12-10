import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rake", version: "v13.3.0" }],
  units: [{ name: "rake", tsRoot: "packages/rake/lib", testRoot: "packages/rake/test/", privates: true }],
} satisfies PackageParityConfig;
