import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "mail", version: "2.8.1" }],
  units: [{ name: "mail", tsRoot: "packages/mail/lib", testRoot: "packages/mail/test/", privates: true }],
} satisfies PackageParityConfig;
