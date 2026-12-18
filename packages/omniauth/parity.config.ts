import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "omniauth", version: "v2.4.2" }],
  units: [{ name: "omniauth", tsRoot: "packages/omniauth/lib", testRoot: "packages/omniauth/test/", privates: true }],
} satisfies PackageParityConfig;
