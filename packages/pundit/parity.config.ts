import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "pundit", version: "v2.5.2" }],
  units: [
    {
      name: "pundit",
      tsRoot: "packages/pundit/lib",
      testRoot: "packages/pundit/test/",
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
