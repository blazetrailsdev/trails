import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rotp", version: "v6.4.0" }],
  units: [
    {
      name: "rotp",
      tsRoot: "packages/rotp/lib",
      testRoot: "packages/rotp/test/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
