import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "devise", version: "v5.0.4" }],
  unportedFiles: [
    {
      pattern: "generators/mongoid/devise_generator.rb",
      testFile: "generators/mongoid_generator_test.rb",
      package: "devise",
      reason: "PERMANENT: trails has no Mongoid ORM port (operator ruling); only the Active Record ORM is supported.",
    },
  ],
  units: [{ name: "devise", tsRoot: "packages/devise/lib", testRoot: "packages/devise/test/", extraSurface: "rowless" }],
  exempt: { hookDefinition: "CONVERGEABLE hook-definitions-scored-in-the-gem-units", paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "The engine's `app/` files are ported under the package's own `app/` directory.",
        files: {
          "devise:devise_controller.rb": "app/controllers/devise-controller.ts",
          "devise:devise/confirmations_controller.rb": "app/controllers/devise/confirmations-controller.ts",
          "devise:devise/omniauth_callbacks_controller.rb": "app/controllers/devise/omniauth-callbacks-controller.ts",
          "devise:devise/passwords_controller.rb": "app/controllers/devise/passwords-controller.ts",
          "devise:devise/registrations_controller.rb": "app/controllers/devise/registrations-controller.ts",
          "devise:devise/sessions_controller.rb": "app/controllers/devise/sessions-controller.ts",
          "devise:devise/unlocks_controller.rb": "app/controllers/devise/unlocks-controller.ts",
          "devise:devise_helper.rb": "app/helpers/devise-helper.ts",
          "devise:devise/mailer.rb": "app/mailers/devise/mailer.ts",
        },
      },
    ],
  },
} satisfies PackageParityConfig;
