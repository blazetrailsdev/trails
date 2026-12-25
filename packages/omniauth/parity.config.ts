import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "omniauth", version: "v2.4.2" }],
  units: [{ name: "omniauth", tsRoot: "packages/omniauth/lib", testRoot: "packages/omniauth/test/", privates: true, extraSurface: "rowless", classPathSeats: true }],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
