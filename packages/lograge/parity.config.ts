import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [
    { name: "lograge", version: "v0.16.0" },
    { name: "lines-ruby", version: "v0.9.1" },
    { name: "logstash", version: "v1.2.2" },
  ],
  units: [
    {
      name: "lograge",
      tsRoot: "packages/lograge/lib",
      testRoot: "packages/lograge/test/",
      testGlobs: ["packages/lograge/test/{,formatters/,formatters/helpers/,log-subscribers/}*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
    {
      name: "lines",
      tsRoot: "packages/lograge/lib/lines",
      testRoot: "packages/lograge/test/lines/",
      testGlobs: ["packages/lograge/test/lines/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
    {
      name: "logstash-event",
      tsRoot: "packages/lograge/lib/logstash-event",
      testRoot: "packages/lograge/test/logstash-event/",
      testGlobs: ["packages/lograge/test/logstash-event/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
