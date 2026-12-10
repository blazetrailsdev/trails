import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "et-orbi", version: "v1.2.11" }],
  marks: ["block-param", "extra-surface-internal", "param-name"],
  units: [{ name: "et-orbi", tsRoot: "packages/et-orbi/lib", testRoot: "packages/et-orbi/test/" }],
} satisfies PackageParityConfig;
