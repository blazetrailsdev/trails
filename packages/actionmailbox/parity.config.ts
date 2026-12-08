import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "actionmailbox", tsRoot: "packages/actionmailbox/lib", testRoot: "packages/actionmailbox/test/", privates: true }],
} satisfies PackageParityConfig;
