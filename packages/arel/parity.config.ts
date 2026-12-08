import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "arel", tsRoot: "packages/arel/lib", testRoot: "packages/arel/test/", privates: true }],
} satisfies PackageParityConfig;
