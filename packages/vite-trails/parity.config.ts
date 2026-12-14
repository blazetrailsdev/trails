import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "vite_ruby", version: "v3.11.1" }],
  units: [{ name: "vite-trails", tsRoot: "packages/vite-trails/lib", testRoot: "packages/vite-trails/test/", privates: true }],
  exempt: { callArgsNaming: "CONVERGEABLE call-args-naming-enroll-zero-row-units" },
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "The `vite_rails` gem's entry file takes the trails package's name.",
        files: { "vite-trails:vite_rails.rb": "vite-trails.ts" },
      },
    ],
  },
} satisfies PackageParityConfig;
