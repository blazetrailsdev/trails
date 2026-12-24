import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-timeout", version: "v0.7.0" }],
  units: [{ name: "rack-timeout", tsRoot: "packages/rack-timeout/lib", testRoot: "packages/rack-timeout/test/", privates: true }],
} satisfies PackageParityConfig;
