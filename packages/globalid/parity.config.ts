import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "globalid", version: "v1.3.0" }],
  marks: ["arm-throw", "block-param", "extra-surface-internal", "param-name"],
  units: [{ name: "globalid", tsRoot: "packages/globalid/lib", testRoot: "packages/globalid/test/", privates: true }],
} satisfies PackageParityConfig;
