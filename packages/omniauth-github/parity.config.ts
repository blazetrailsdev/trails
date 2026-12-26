import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "omniauth-github", version: "v2.0.1" }],
  units: [
    {
      name: "omniauth-github",
      tsRoot: "packages/omniauth-github/lib/omniauth",
      testRoot: "packages/omniauth-github/test/",
      testGlobs: ["packages/omniauth-github/test/omniauth/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  exempt: { hookDefinition: "CONVERGEABLE hook-definitions-scored-in-the-gem-units", paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
