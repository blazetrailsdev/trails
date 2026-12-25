import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-attack", version: "v6.8.0" }],
  units: [{ name: "rack-attack", tsRoot: "packages/rack-attack/lib", testRoot: "packages/rack-attack/test/", privates: true, extraSurface: "rowless" }],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
