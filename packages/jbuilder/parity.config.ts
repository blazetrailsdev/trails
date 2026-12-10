import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "jbuilder", version: "v2.14.1" }],
  units: [{ name: "jbuilder", tsRoot: "packages/jbuilder/lib", testRoot: "packages/jbuilder/test/" }],
} satisfies PackageParityConfig;
