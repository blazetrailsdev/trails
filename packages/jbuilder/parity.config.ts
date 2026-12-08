import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "jbuilder", tsRoot: "packages/jbuilder/lib", testRoot: "packages/jbuilder/test/" }],
} satisfies PackageParityConfig;
