import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "net-smtp", tsRoot: "packages/net-smtp/lib", testRoot: "packages/net-smtp/test/", privates: true }],
} satisfies PackageParityConfig;
