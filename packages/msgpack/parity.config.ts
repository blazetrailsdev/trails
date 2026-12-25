import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "msgpack", version: "v1.8.0" }],
  units: [{ name: "msgpack", tsRoot: "packages/msgpack/lib", testRoot: "packages/msgpack/test/", privates: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    rubyFileTsOverrideGroups: [
      { reason: "The gem's umbrella file (`lib/msgpack.rb`, scanned one level above libPath) owns real surface, unlike Rails' umbrella files. Without this the default rule would expect `../msgpack.ts`, outside the package's `lib`.", files: { "msgpack:../msgpack.rb": "msgpack.ts" } },
    ],
  },
} satisfies PackageParityConfig;
