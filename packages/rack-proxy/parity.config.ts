import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-proxy", version: "v2.0.1" }],
  units: [{ name: "rack-proxy", tsRoot: "packages/rack-proxy/lib", testRoot: "packages/rack-proxy/test/", privates: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
