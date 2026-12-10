import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "net-smtp", version: "v0.5.1" }],
  units: [{ name: "net-smtp", tsRoot: "packages/net-smtp/lib", testRoot: "packages/net-smtp/test/", privates: true }],
} satisfies PackageParityConfig;
