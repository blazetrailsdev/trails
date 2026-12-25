import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "devise-i18n", version: "v1.16.1" }],
  units: [
    {
      name: "devise-i18n",
      tsRoot: "packages/devise-i18n/lib",
      testRoot: "packages/devise-i18n/test/",
      privates: true,
      extraSurface: "rowless",
    },
  ],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
