import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "redis-client", version: "v0.32.0" }],
  units: [
    {
      name: "redis-client",
      tsRoot: "packages/redis-client/lib",
      testRoot: "packages/redis-client/test/",
      privates: true,
      extraSurface: "rowless",
    },
  ],
  exempt: {
    paramNames: "CONVERGEABLE param-names-enroll-all",
    inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all",
    testGates: "CONVERGEABLE test-gates-enroll-all",
  },
  unportedFiles: [
    {
      pattern: "hiredis",
      package: "redis-client",
      reason: "PERMANENT. The hiredis-client gem (`hiredis-client/**`, `test/hiredis/**`) binds the " + "hiredis C library as a driver. `RubyConnection` is the only driver trails ports.",
    },
  ],
} satisfies PackageParityConfig;
