import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "redis", version: "v6.1.1" }],
  marks: ["arm-throw", "extra-surface-internal"],
  units: [{ name: "redis", tsRoot: "packages/redis/lib", testRoot: "packages/redis/test/", privates: true }],
} satisfies PackageParityConfig;
