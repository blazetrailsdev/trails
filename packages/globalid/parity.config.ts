import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "globalid", tsRoot: "packages/globalid/lib", testRoot: "packages/globalid/test/", privates: true }],
} satisfies PackageParityConfig;
