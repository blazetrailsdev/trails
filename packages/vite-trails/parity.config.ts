import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "vite_ruby", version: "v3.11.1" }],
  units: [{ name: "vite-trails", tsRoot: "packages/vite-trails/lib", testRoot: "packages/vite-trails/test/", privates: true }],
  exempt: { callArgsNaming: "CONVERGEABLE call-args-naming-enroll-zero-row-units" },
  conventions: { rubyFileTsOverrideGroups: [{ reason: "The TS file's name or directory differs from the Ruby one: an engine's app/ layout, a renamed gem entry file, or a module folded into the file trails ports it with.", files: { "vite-trails:vite_rails.rb": "vite-trails.ts" } }] },
} satisfies PackageParityConfig;
