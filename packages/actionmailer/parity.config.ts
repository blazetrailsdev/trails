import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "actionmailer", tsRoot: "packages/actionmailer/lib", testRoot: "packages/actionmailer/test/", privates: true }],
} satisfies PackageParityConfig;
