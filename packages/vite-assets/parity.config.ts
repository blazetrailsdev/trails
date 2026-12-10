import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "vite_ruby", version: "v3.11.1" }],
  units: [{ name: "vite-assets", tsRoot: "packages/vite-assets/lib", testRoot: "packages/vite-assets/test/", privates: true }],
} satisfies PackageParityConfig;
