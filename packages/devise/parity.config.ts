import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "devise", version: "v5.0.4" }],
  marks: ["arm-throw", "extra-surface-internal"],
  units: [{ name: "devise", tsRoot: "packages/devise/lib", testRoot: "packages/devise/test/" }],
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
