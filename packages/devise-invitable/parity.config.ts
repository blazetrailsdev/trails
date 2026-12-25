import type { PackageParityConfig } from "../parity/lib/config.js";

const mongoid = "PERMANENT: trails has no Mongoid ORM port (operator ruling); only the Active Record ORM is supported.";
const upgrade = "PERMANENT: rewrites the invitation columns devise_invitable 1.x and 2.x kept on the resource's table; no trails release ever shipped those columns, so there is nothing to upgrade from (RFC 0387).";

export default {
  sources: [{ name: "devise_invitable", version: "v3.1.0" }],
  unportedFiles: [
    { pattern: "migrator.rb", package: "devise-invitable", reason: mongoid },
    {
      pattern: "generators/mongoid/devise_invitable_install_generator.rb",
      package: "devise-invitable",
      reason: mongoid,
    },
    {
      pattern: "generators/mongoid/devise_invitable_upgrade_generator.rb",
      package: "devise-invitable",
      reason: mongoid,
    },
    {
      pattern: "generators/active_record/devise_invitable_upgrade_generator.rb",
      package: "devise-invitable",
      reason: upgrade,
    },
    {
      pattern: "generators/devise_invitable/upgrade_generator.rb",
      package: "devise-invitable",
      reason: upgrade,
    },
  ],
  units: [
    {
      name: "devise-invitable",
      tsRoot: "packages/devise-invitable/lib",
      testRoot: "packages/devise-invitable/test/",
      extraSurface: "rowless",
    },
  ],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    scopedSkipGroups: [
      {
        reason: "PERMANENT: defined only `if defined?(Devise::BaseSanitizer)`, the Devise 3 sanitizer; the vendored devise does not define it, so Ruby never defines these methods and `ParameterSanitizer#initialize` is the live arm.",
        names: ["invite", "accept_invitation", "permit", "attributes_for"],
        rubyFiles: ["parameter_sanitizer.rb"],
        packages: ["devise-invitable"],
      },
    ],
    rubyFileTsOverrideGroups: [
      {
        reason: "The engine's `app/` files are ported under the package's own `app/` directory.",
        files: {
          "devise-invitable:devise/invitations_controller.rb": "app/controllers/devise/invitations-controller.ts",
          "devise-invitable:devise_invitable/registrations_controller.rb": "app/controllers/devise-invitable/registrations-controller.ts",
        },
      },
    ],
  },
} satisfies PackageParityConfig;
