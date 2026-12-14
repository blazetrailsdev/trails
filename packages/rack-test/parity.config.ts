import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-test", version: "v2.2.0" }],
  marks: ["arm-throw", "extra-surface-internal"],
  units: [{ name: "rack-test", tsRoot: "packages/rack-test/lib", testRoot: "packages/rack-test/test/", privates: true }],
} satisfies PackageParityConfig;
