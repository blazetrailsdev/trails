import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "useragent", version: "v0.16.11" }],
  marks: ["arm-throw", "block-param", "extra-surface-internal", "param-name"],
  units: [{ name: "useragent", tsRoot: "packages/useragent/lib", testRoot: "packages/useragent/test/", privates: true }],
} satisfies PackageParityConfig;
