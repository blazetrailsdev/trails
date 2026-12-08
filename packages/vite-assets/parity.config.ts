import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "vite-assets", tsRoot: "packages/vite-assets/lib", testRoot: "packages/vite-assets/test/", privates: true }],
} satisfies PackageParityConfig;
