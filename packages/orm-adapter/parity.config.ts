import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "orm-adapter", tsRoot: "packages/orm-adapter/lib", testRoot: "packages/orm-adapter/test/" }],
} satisfies PackageParityConfig;
