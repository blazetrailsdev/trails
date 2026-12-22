import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails_email_validator", version: "v0.1.4" }],
  units: [
    {
      name: "rails-email-validator",
      tsRoot: "packages/rails-email-validator/lib",
      testRoot: "packages/rails-email-validator/test/",
    },
  ],
} satisfies PackageParityConfig;
