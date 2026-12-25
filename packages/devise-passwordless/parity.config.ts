import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "devise-passwordless", version: "v1.1.0" }],
  units: [
    {
      name: "devise-passwordless",
      tsRoot: "packages/devise-passwordless/lib",
      testRoot: "packages/devise-passwordless/test/",
      privates: true,
      extraSurface: "rowless",
    },
  ],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "The engine's `app/` files are ported under the package's own `app/` directory.",
        files: {
          "devise-passwordless:devise/magic_links_controller.rb": "app/controllers/devise/magic-links-controller.ts",
          "devise-passwordless:devise/passwordless/sessions_controller.rb": "app/controllers/devise/passwordless/sessions-controller.ts",
          "devise-passwordless:devise/passwordless/mailer.rb": "app/mailers/devise/passwordless/mailer.ts",
        },
      },
    ],
  },
} satisfies PackageParityConfig;
