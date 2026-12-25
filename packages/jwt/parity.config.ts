import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "ruby-jwt", version: "v3.3.1" }],
  units: [{ name: "jwt", tsRoot: "packages/jwt/lib", testRoot: "packages/jwt/test/" }],
  exempt: {
    hookDefinition: "CONVERGEABLE hook-definitions-scored-in-the-gem-units",
    armThrow: "CONVERGEABLE arm-throw-enroll-all",
    paramNames: "CONVERGEABLE param-names-enroll-all",
    extraSurface: "CONVERGEABLE extra-surface-enroll-all",
    inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all",
    testGates: "CONVERGEABLE test-gates-enroll-all",
  },
} satisfies PackageParityConfig;
