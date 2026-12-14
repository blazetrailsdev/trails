import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "msgpack", version: "v1.8.0" }],
  marks: ["unexported"],
  units: [{ name: "msgpack", tsRoot: "packages/msgpack/lib", testRoot: "packages/msgpack/test/", privates: true }],
  exempt: { callArgsNaming: "CONVERGEABLE call-args-naming-enroll-zero-row-units" },
  conventions: {
    rubyFileTsOverrideGroups: [
      { reason: "The gem's umbrella file (`lib/msgpack.rb`, scanned one level above libPath) owns real surface, unlike Rails' umbrella files. Without this the default rule would expect `../msgpack.ts`, outside the package's `lib`.", files: { "msgpack:../msgpack.rb": "msgpack.ts" } },
    ],
  },
} satisfies PackageParityConfig;
