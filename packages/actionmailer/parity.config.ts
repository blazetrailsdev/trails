import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  units: [{ name: "actionmailer", tsRoot: "packages/actionmailer/lib", testRoot: "packages/actionmailer/test/", privates: true }],
} satisfies PackageParityConfig;
