import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "rack-proxy", tsRoot: "packages/rack-proxy/lib", testRoot: "packages/rack-proxy/test/", privates: true }],
} satisfies PackageParityConfig;
