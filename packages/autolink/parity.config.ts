import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails_autolink", version: "v1.1.8" }],
  units: [{ name: "autolink", tsRoot: "packages/autolink/lib", testRoot: "packages/autolink/test/" }],
} satisfies PackageParityConfig;
