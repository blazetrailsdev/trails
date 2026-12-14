import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "mail", version: "2.9.0" }],
  units: [{ name: "mail", tsRoot: "packages/mail/lib", testRoot: "packages/mail/test/", privates: true }],
} satisfies PackageParityConfig;
