import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "connection_pool", version: "v3.0.3" }],
  marks: ["arm-throw", "block-param", "extra-surface-internal", "param-name"],
  units: [
    {
      name: "connection-pool",
      tsRoot: "packages/connection-pool/lib",
      testRoot: "packages/connection-pool/test/",
      privates: true,
    },
  ],
} satisfies PackageParityConfig;
