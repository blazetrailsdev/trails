import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails_autolink", version: "v1.1.8" }],
  units: [{ name: "autolink", tsRoot: "packages/autolink/lib", testRoot: "packages/autolink/test/", extraSurface: "rowless" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
