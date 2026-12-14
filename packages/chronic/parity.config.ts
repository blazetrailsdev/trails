import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "chronic", version: "v0.10.2" }],
  marks: ["block-param", "extra-surface-internal", "param-name"],
  units: [{ name: "chronic", tsRoot: "packages/chronic/lib", testRoot: "packages/chronic/test/" }],
  conventions: {
    rubyFileTsOverrideGroups: [
      { reason: "The gem's umbrella file (`lib/chronic.rb`, scanned one level above libPath) owns real surface, unlike Rails' umbrella files. Without this the default rule would expect `../chronic.ts`, outside the package's `lib`.", files: { "chronic:../chronic.rb": "chronic.ts" } },
    ],
  },
} satisfies PackageParityConfig;
