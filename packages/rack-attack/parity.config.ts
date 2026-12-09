import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "rack-attack", tsRoot: "packages/rack-attack/lib", testRoot: "packages/rack-attack/test/", privates: true }],
} satisfies PackageParityConfig;
