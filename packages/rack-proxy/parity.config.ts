import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-proxy", version: "v2.0.1" }],
  units: [{ name: "rack-proxy", tsRoot: "packages/rack-proxy/lib", testRoot: "packages/rack-proxy/test/", privates: true }],
} satisfies PackageParityConfig;
