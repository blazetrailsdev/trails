import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "jwt", tsRoot: "packages/jwt/lib", testRoot: "packages/jwt/test/" }],
} satisfies PackageParityConfig;
