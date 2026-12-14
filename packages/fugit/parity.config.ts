import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "fugit", version: "v1.11.1" }],
  units: [{ name: "fugit", tsRoot: "packages/fugit/lib", testRoot: "packages/fugit/test/" }],
} satisfies PackageParityConfig;
