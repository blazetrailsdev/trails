import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "ruby-jwt", version: "v3.3.1" }],
  units: [{ name: "jwt", tsRoot: "packages/jwt/lib", testRoot: "packages/jwt/test/" }],
} satisfies PackageParityConfig;
