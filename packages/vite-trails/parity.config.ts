import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "vite_ruby", version: "v3.11.1" }],
  units: [{ name: "vite-trails", tsRoot: "packages/vite-trails/lib", testRoot: "packages/vite-trails/test/", privates: true, classPathSeats: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "The `vite_rails` gem's entry file takes the trails package's name.",
        files: { "vite-trails:vite_rails.rb": "vite-trails.ts" },
      },
    ],
  },
} satisfies PackageParityConfig;
