import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "fugit", version: "v1.12.1" }],
  units: [{ name: "fugit", tsRoot: "packages/fugit/lib", testRoot: "packages/fugit/test/", extraSurface: "rowless", ownMovedCredit: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
