import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "devise-i18n", version: "v1.12.1" }],
  unportedFiles: [
    {
      pattern: "generators/devise/templates/simple_form_for/",
      package: "devise-i18n",
      reason: "PERMANENT: trails has no simple_form port (operator ruling, RFC 0386 Open question 2), so neither these templates nor the `SimpleFormForGenerator` that copies them is ported.",
    },
  ],
  units: [
    {
      name: "devise-i18n",
      tsRoot: "packages/devise-i18n/lib",
      testRoot: "packages/devise-i18n/test/",
      privates: true,
    },
  ],
} satisfies PackageParityConfig;
