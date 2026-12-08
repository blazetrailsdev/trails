import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "autolink", tsRoot: "packages/autolink/lib", testRoot: "packages/autolink/test/" }],
} satisfies PackageParityConfig;
