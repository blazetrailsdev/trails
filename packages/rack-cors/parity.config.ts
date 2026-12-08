import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "rack-cors", tsRoot: "packages/rack-cors/lib", testRoot: "packages/rack-cors/test/", privates: true }],
} satisfies PackageParityConfig;
