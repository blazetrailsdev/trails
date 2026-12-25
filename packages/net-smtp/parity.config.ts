import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "net-smtp", version: "v0.5.1" }],
  units: [{ name: "net-smtp", tsRoot: "packages/net-smtp/lib", testRoot: "packages/net-smtp/test/", privates: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
