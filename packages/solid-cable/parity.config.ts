import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "solid_cable", version: "v3.0.12" }],
  units: [{ name: "solid-cable", tsRoot: "packages/solid-cable/lib", testRoot: "packages/solid-cable/test/" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
