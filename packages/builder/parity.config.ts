import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "builder", version: "v3.3.0" }],
  marks: ["block-param", "extra-surface-internal", "param-name"],
  units: [{ name: "builder", tsRoot: "packages/builder/lib", testRoot: "packages/builder/test/" }],
} satisfies PackageParityConfig;
