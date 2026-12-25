import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "builder", version: "v3.3.0" }],
  units: [{ name: "builder", tsRoot: "packages/builder/lib", testRoot: "packages/builder/test/", extraSurface: "rowless" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
