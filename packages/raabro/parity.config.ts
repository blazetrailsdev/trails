import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "raabro", version: "v1.4.0" }],
  units: [{ name: "raabro", tsRoot: "packages/raabro/lib", testRoot: "packages/raabro/test/", extraSurface: "rowless", ownMovedCredit: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
