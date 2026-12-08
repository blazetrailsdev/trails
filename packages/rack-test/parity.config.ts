import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "rack-test", tsRoot: "packages/rack-test/lib", testRoot: "packages/rack-test/test/", privates: true }],
} satisfies PackageParityConfig;
