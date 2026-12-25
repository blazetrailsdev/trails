import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-test", version: "v2.2.0" }],
  units: [{ name: "rack-test", tsRoot: "packages/rack-test/lib", testRoot: "packages/rack-test/test/", privates: true, extraSurface: "rowless" }],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
