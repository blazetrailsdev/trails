import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "fugit", tsRoot: "packages/fugit/lib", testRoot: "packages/fugit/test/" }],
} satisfies PackageParityConfig;
