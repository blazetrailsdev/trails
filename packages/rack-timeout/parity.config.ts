import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-timeout", version: "v0.7.0" }],
  units: [{ name: "rack-timeout", tsRoot: "packages/rack-timeout/lib", testRoot: "packages/rack-timeout/test/", privates: true, extraSurface: "rowless" }],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
