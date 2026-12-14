import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "vite_ruby", version: "v3.11.1" }],
  units: [{ name: "vite-assets", tsRoot: "packages/vite-assets/lib", testRoot: "packages/vite-assets/test/", privates: true }],
  conventions: { rubyFileTsOverrideGroups: [{ reason: "The TS file's name or directory differs from the Ruby one: an engine's app/ layout, a renamed gem entry file, or a module folded into the file trails ports it with.", files: { "vite-assets:vite_ruby.rb": "vite-assets.ts" } }] },
} satisfies PackageParityConfig;
