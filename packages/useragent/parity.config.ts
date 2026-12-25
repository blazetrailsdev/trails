import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "useragent", version: "v0.16.11" }],
  units: [{ name: "useragent", tsRoot: "packages/useragent/lib", testRoot: "packages/useragent/test/", privates: true, extraSurface: "rowless" }],
  exempt: { inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
