import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails-i18n", version: "v8.1.2" }],
  units: [
    {
      name: "trails-i18n",
      tsRoot: "packages/trails-i18n/lib",
      testRoot: "packages/trails-i18n/test/",
      privates: true,
      extraSurface: "rowless",
    },
  ],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "The gem's entry file takes the trails package's name.",
        files: { "trails-i18n:rails_i18n.rb": "trails-i18n.ts" },
      },
    ],
  },
} satisfies PackageParityConfig;
