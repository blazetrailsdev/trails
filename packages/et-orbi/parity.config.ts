import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "et-orbi", version: "v1.4.0" }],
  marks: ["block-param", "extra-surface-internal", "param-name"],
  units: [{ name: "et-orbi", tsRoot: "packages/et-orbi/lib", testRoot: "packages/et-orbi/test/" }],
  conventions: {
    rubyFileTsOverrideGroups: [
      { reason: "The gem's umbrella file (`lib/et-orbi.rb`, scanned one level above libPath) owns real surface, unlike Rails' umbrella files. Without this the default rule would expect `../et-orbi.ts`, outside the package's `lib`.", files: { "et-orbi:../et-orbi.rb": "et-orbi.ts" } },
    ],
  },
} satisfies PackageParityConfig;
