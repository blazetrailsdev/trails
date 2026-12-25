import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "redis", version: "v6.1.1" }],
  units: [{ name: "redis", tsRoot: "packages/redis/lib", testRoot: "packages/redis/test/", privates: true, extraSurface: "rowless" }],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
