import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "chronic", version: "v0.10.2" }],
  units: [{ name: "chronic", tsRoot: "packages/chronic/lib", testRoot: "packages/chronic/test/", extraSurface: "rowless" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    rubyFileTsOverrideGroups: [
      { reason: "The gem's umbrella file (`lib/chronic.rb`, scanned one level above libPath) owns real surface, unlike Rails' umbrella files. Without this the default rule would expect `../chronic.ts`, outside the package's `lib`.", files: { "chronic:../chronic.rb": "chronic.ts" } },
    ],
  },
} satisfies PackageParityConfig;
