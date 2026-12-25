import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "globalid", version: "v1.3.0" }],
  units: [{ name: "globalid", tsRoot: "packages/globalid/lib", testRoot: "packages/globalid/test/", privates: true, extraSurface: "rowless", ownMovedCredit: true }],
  exempt: { inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "`GlobalID` is first defined by `fixture_set.rb`'s reopening, so the class's entire surface — every method in `global_id.rb` itself — buckets there.",
        files: { "globalid:global_id.rb": "global-id.ts" },
      },
    ],
  },
} satisfies PackageParityConfig;
