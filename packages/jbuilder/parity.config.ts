import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "jbuilder", version: "v2.15.0" }],
  units: [{ name: "jbuilder", tsRoot: "packages/jbuilder/lib", testRoot: "packages/jbuilder/test/" }],
} satisfies PackageParityConfig;
