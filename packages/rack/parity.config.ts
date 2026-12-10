import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack", version: "v3.2.8" }],
  marks: ["arm-throw", "block-param", "extra-surface-internal", "param-name", "unexported"],
  units: [{ name: "rack", tsRoot: "packages/rack/lib", testRoot: "packages/rack/test/", privates: true }],
} satisfies PackageParityConfig;
