import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "globalid", version: "v1.3.0" }],
  marks: ["arm-throw", "block-param", "extra-surface-internal", "param-name"],
  units: [{ name: "globalid", tsRoot: "packages/globalid/lib", testRoot: "packages/globalid/test/", privates: true }],
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "`GlobalID` is first defined by `fixture_set.rb`'s reopening, so the class's entire surface — every method in `global_id.rb` itself — buckets there.",
        files: { "globalid:global_id.rb": "global-id.ts" },
      },
    ],
  },
} satisfies PackageParityConfig;
