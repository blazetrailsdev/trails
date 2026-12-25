import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "mini_magick", version: "v5.3.1" }],
  units: [{ name: "mini-magick", tsRoot: "packages/mini-magick/lib", testGlobs: ["packages/mini-magick/test/**/*.test.ts", "packages/mini-magick/test/**/behaviors/*-behavior.ts"], extraSurface: "rowless" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
