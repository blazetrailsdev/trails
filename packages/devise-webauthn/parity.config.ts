import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "devise-webauthn", version: "v0.6.0" }],
  units: [
    {
      name: "devise-webauthn",
      tsRoot: "packages/devise-webauthn/lib",
      testRoot: "packages/devise-webauthn/test/",
      privates: true,
      extraSurface: "rowless",
    },
  ],
  conventions: {
    scopedSkipGroups: [
      {
        reason: "The importmap-rails branch (`javascript_configuration_generator.rb:15-17,27-29,35-48`) is not ported: trails serves JavaScript through Vite " + '(docs/porting/out-of-scope.md, "importmap-rails and propshaft are out of scope"). PERMANENT.',
        names: ["importmap?", "setup_importmap"],
        rubyFiles: ["generators/devise/webauthn/javascript_configuration/javascript_configuration_generator.rb"],
      },
    ],
    rubyFileTsOverrideGroups: [
      {
        reason: "The engine's `app/` files are ported under the package's own `app/` directory.",
        files: {
          "devise-webauthn:devise/passkey_authentication_options_controller.rb": "app/controllers/devise/passkey-authentication-options-controller.ts",
          "devise-webauthn:devise/passkey_registration_options_controller.rb": "app/controllers/devise/passkey-registration-options-controller.ts",
          "devise-webauthn:devise/passkeys_controller.rb": "app/controllers/devise/passkeys-controller.ts",
          "devise-webauthn:devise/second_factor_webauthn_credentials_controller.rb": "app/controllers/devise/second-factor-webauthn-credentials-controller.ts",
          "devise-webauthn:devise/security_key_authentication_options_controller.rb": "app/controllers/devise/security-key-authentication-options-controller.ts",
          "devise-webauthn:devise/security_key_registration_options_controller.rb": "app/controllers/devise/security-key-registration-options-controller.ts",
          "devise-webauthn:devise/two_factor_authentications_controller.rb": "app/controllers/devise/two-factor-authentications-controller.ts",
        },
      },
    ],
  },
} satisfies PackageParityConfig;
