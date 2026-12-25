import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-session", version: "v2.1.2" }],
  units: [{ name: "rack-session", tsRoot: "packages/rack-session/lib", testRoot: "packages/rack-session/test/", privates: true, extraSurface: "rowless" }],
  exempt: {
    hookDefinition: "CONVERGEABLE hook-definitions-scored-in-the-gem-units",
    paramNames: "CONVERGEABLE param-names-enroll-all",
    inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all",
    inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all",
    testGates: "CONVERGEABLE test-gates-enroll-all",
  },
} satisfies PackageParityConfig;
