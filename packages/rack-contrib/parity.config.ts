import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [
    { name: "rack-contrib", version: "v2.5.0" },
    { name: "csshttprequest", version: "v1.0.3" },
    { name: "ruby-prof", version: "2.0.5" },
  ],
  units: [
    { name: "rack-contrib", tsRoot: "packages/rack-contrib/lib", testRoot: "packages/rack-contrib/test/", privates: true, extraSurface: "rowless", classPathSeats: true },
    { name: "csshttprequest", tsRoot: "packages/rack-contrib/lib/csshttprequest", privates: true, extraSurface: "rowless" },
  ],
  exempt: { testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
