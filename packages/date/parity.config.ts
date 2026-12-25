import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "date", version: "v3.5.1" }],
  units: [{ name: "date", tsRoot: "packages/date/lib", testRoot: "packages/date/test/" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [
    {
      testFile: "test_date_ractor.rb",
      package: "date",
      reason: "Ractor is Ruby's actor-based parallelism primitive — the file exercises " + "`Ractor.make_shareable`/`Ractor.new` round-tripping of a Date across " + "isolated interpreter states. JS is single-threaded and has no analogue, " + "same reason `promise.rb` is excluded above.",
    },
    {
      testFile: "test_date_marshal.rb",
      package: "date",
      reason: "Ruby's Marshal binary object format — `Marshal.dump`/`Marshal.load` of a " + "Date, including the frozen-string and instance-variable round trip. " + "Not applicable: JS has no Marshal, and the wire format is Ruby-only.",
    },
  ],
} satisfies PackageParityConfig;
