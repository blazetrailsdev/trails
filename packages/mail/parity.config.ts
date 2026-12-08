import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "mail", tsRoot: "packages/mail/lib", testRoot: "packages/mail/test/", privates: true }],
} satisfies PackageParityConfig;
