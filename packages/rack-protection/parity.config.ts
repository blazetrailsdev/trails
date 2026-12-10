import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-protection", version: "v4.2.2" }],
  units: [{ name: "rack-protection", tsRoot: "packages/rack-protection/lib", testRoot: "packages/rack-protection/test/", privates: true }],
} satisfies PackageParityConfig;
