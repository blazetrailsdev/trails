import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "orm_adapter", version: "v0.5.0" }],
  units: [{ name: "orm-adapter", tsRoot: "packages/orm-adapter/lib", testRoot: "packages/orm-adapter/test/" }],
} satisfies PackageParityConfig;
