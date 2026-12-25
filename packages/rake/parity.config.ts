import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rake", version: "v13.4.2" }],
  units: [{ name: "rake", tsRoot: "packages/rake/lib", testRoot: "packages/rake/test/", privates: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
