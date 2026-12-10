import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "responders", version: "v3.2.1" }],
  marks: ["arm-throw", "extra-surface-internal"],
  units: [{ name: "responders", tsRoot: "packages/responders/lib", testRoot: "packages/responders/test/" }],
} satisfies PackageParityConfig;
