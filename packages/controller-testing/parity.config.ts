import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails-controller-testing", version: "v1.0.5" }],
  marks: ["arm-throw", "extra-surface-internal"],
  units: [{ name: "controller-testing", tsRoot: "packages/controller-testing/lib", testRoot: "packages/controller-testing/test/" }],
} satisfies PackageParityConfig;
