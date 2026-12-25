import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-cors", version: "v3.0.0" }],
  units: [{ name: "rack-cors", tsRoot: "packages/rack-cors/lib", testRoot: "packages/rack-cors/test/", privates: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
