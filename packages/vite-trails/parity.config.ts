import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "vite-trails", tsRoot: "packages/vite-trails/lib", testRoot: "packages/vite-trails/test/", privates: true }],
} satisfies PackageParityConfig;
