import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "omniauth-rails_csrf_protection", version: "v2.0.1" }],
  units: [
    {
      name: "omniauth-rails-csrf-protection",
      tsRoot: "packages/omniauth-rails-csrf-protection/lib",
      testRoot: "packages/omniauth-rails-csrf-protection/test/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
