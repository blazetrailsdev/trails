import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "useragent", tsRoot: "packages/useragent/lib", testRoot: "packages/useragent/test/", privates: true }],
} satisfies PackageParityConfig;
