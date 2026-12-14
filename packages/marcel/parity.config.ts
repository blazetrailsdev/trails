import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "marcel", version: "v1.1.1" }],
  marks: ["block-param", "extra-surface-internal", "param-name"],
  units: [{ name: "marcel", tsRoot: "packages/marcel/lib", testRoot: "packages/marcel/test/" }],
} satisfies PackageParityConfig;
