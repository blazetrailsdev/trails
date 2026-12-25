import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "omniauth-oauth2", version: "v1.10.2" }],
  units: [
    {
      name: "omniauth-oauth2",
      tsRoot: "packages/omniauth-oauth2/lib/omniauth",
      testRoot: "packages/omniauth-oauth2/test/",
      testGlobs: ["packages/omniauth-oauth2/test/omniauth/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  exempt: { hookDefinition: "CONVERGEABLE hook-definitions-scored-in-the-gem-units", paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
