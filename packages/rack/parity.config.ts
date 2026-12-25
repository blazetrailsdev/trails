import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack", version: "v3.2.8" }],
  units: [{ name: "rack", tsRoot: "packages/rack/lib", testRoot: "packages/rack/test/", privates: true, extraSurface: "rowless" }],
  exempt: { inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
