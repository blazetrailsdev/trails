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
    },
    {
      name: "lines",
      tsRoot: "packages/lograge/lib/lines",
      testRoot: "packages/lograge/test/lines/",
      testGlobs: ["packages/lograge/test/lines/**/*.test.ts"],
      privates: true,
    },
    {
      name: "logstash-event",
      tsRoot: "packages/lograge/lib/logstash-event",
      testRoot: "packages/lograge/test/logstash-event/",
      testGlobs: ["packages/lograge/test/logstash-event/**/*.test.ts"],
      privates: true,
    },
  ],
  conventions: {
    scopedSkipGroups: [
      {
        reason:
          "PERMANENT: logstash's `Time` reopen (logstash/event.rb:9-17) overrides `to_json` and `inspect` on a class " +
          "`packages/date` owns, for every caller in the process. Ruby loads it only with the Logstash formatter; the port " +
          "imports event.ts statically, so it would reach every lograge user. `Event#toJson` encodes through ActiveSupport, " +
          "whose Time is the same `iso8601(3)`.",
        names: ["inspect"],
        rubyFiles: ["event.rb"],
        packages: ["logstash-event"],
      },
      {
        reason: "PERMANENT: `event.rb` defines `to_json` on `Time` as well as on `LogStash::Event`; the `Time` one is skipped for " + "the reason `inspect` is, and `Event#toJson` is the port of the other.",
        names: ["to_json"],
        rubyFiles: ["event.rb"],
        tsMirrorName: "toJson",
        packages: ["logstash-event"],
      },
    ],
  },
} satisfies PackageParityConfig;
