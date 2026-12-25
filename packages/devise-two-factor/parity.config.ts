import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "devise-two-factor", version: "v6.4.1" }],
  units: [
    {
      name: "devise-two-factor",
      tsRoot: "packages/devise-two-factor/lib",
      testRoot: "packages/devise-two-factor/test/",
      privates: true,
      extraSurface: "rowless",
    },
  ],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
