import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "marcel", version: "v1.1.1" }],
  units: [{ name: "marcel", tsRoot: "packages/marcel/lib", testRoot: "packages/marcel/test/", extraSurface: "rowless" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
