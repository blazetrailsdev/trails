import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "jbuilder", version: "v2.15.0" }],
  units: [{ name: "jbuilder", tsRoot: "packages/jbuilder/lib", testRoot: "packages/jbuilder/test/" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
