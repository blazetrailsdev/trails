import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "devise", tsRoot: "packages/devise/lib", testRoot: "packages/devise/test/" }],
} satisfies PackageParityConfig;
