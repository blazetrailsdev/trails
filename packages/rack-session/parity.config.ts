import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-session", version: "v2.1.1" }],
  marks: ["arm-throw", "extra-surface-internal"],
  units: [{ name: "rack-session", tsRoot: "packages/rack-session/lib", testRoot: "packages/rack-session/test/", privates: true }],
} satisfies PackageParityConfig;
