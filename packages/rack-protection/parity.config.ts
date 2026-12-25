import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-protection", version: "v4.2.2" }],
  units: [{ name: "rack-protection", tsRoot: "packages/rack-protection/lib", testRoot: "packages/rack-protection/test/", privates: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
