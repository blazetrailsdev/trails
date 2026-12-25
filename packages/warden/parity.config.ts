import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "warden", version: "v1.2.9" }],
  units: [{ name: "warden", tsRoot: "packages/warden/lib", testRoot: "packages/warden/test/", privates: true, extraSurface: "rowless", classPathSeats: true }],
  exempt: { hookDefinition: "CONVERGEABLE hook-definitions-scored-in-the-gem-units", paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
