import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-attack", version: "v6.8.0" }],
  marks: ["arm-throw", "extra-surface-internal"],
  units: [{ name: "rack-attack", tsRoot: "packages/rack-attack/lib", testRoot: "packages/rack-attack/test/", privates: true }],
} satisfies PackageParityConfig;
