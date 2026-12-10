import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  marks: ["promise-count"],
  units: [{ name: "actionmailbox", tsRoot: "packages/actionmailbox/lib", testRoot: "packages/actionmailbox/test/", privates: true }],
} satisfies PackageParityConfig;
