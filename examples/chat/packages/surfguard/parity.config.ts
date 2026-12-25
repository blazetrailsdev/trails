import type { PackageParityConfig } from "../../../../packages/parity/lib/config.js";

export default {
  sources: [{ name: "surfguard", version: "59e278c01a537755f22791429051891949231ead" }],
  units: [
    {
      name: "surfguard",
      tsRoot: "examples/chat/packages/surfguard/lib",
      testRoot: "examples/chat/packages/surfguard/test/",
    },
  ],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
