import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "rack-protection", tsRoot: "packages/rack-protection/lib", testRoot: "packages/rack-protection/test/", privates: true }],
} satisfies PackageParityConfig;
