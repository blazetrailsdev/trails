import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "warden", version: "v1.2.9" }],
  marks: ["arm-throw", "extra-surface-internal"],
  units: [{ name: "warden", tsRoot: "packages/warden/lib", testRoot: "packages/warden/test/", privates: true }],
} satisfies PackageParityConfig;
