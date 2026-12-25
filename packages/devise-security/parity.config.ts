import type { PackageParityConfig } from "../parity/lib/config.js";

const mongoid = "PERMANENT: trails has no Mongoid ORM port (operator ruling, RFC 0273 Open question 2); only the Active Record ORM is supported.";

export default {
  sources: [{ name: "devise-security", version: "v0.18.0" }],
  unportedFiles: [
    {
      pattern: "models/compatibility/mongoid_patch.rb",
      package: "devise-security",
      reason: mongoid,
    },
    { pattern: "models/mongoid/old_password.rb", package: "devise-security", reason: mongoid },
    { pattern: "orm/mongoid.rb", package: "devise-security", reason: mongoid },
  ],
  units: [
    {
      name: "devise-security",
      tsRoot: "packages/devise-security/lib",
      testRoot: "packages/devise-security/test/",
      extraSurface: "rowless",
    },
  ],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    scopedSkipGroups: [
      {
        reason: "PERMANENT: defined only below Active Record 5.1 (`unless` gem_version guard); trails ports Rails 8, and the port defines them behind the same guard, under the attribute-method spelling the callers dispatch.",
        names: ["saved_change_to_encrypted_password?", "encrypted_password_before_last_save", "will_save_change_to_encrypted_password?"],
        rubyFiles: ["models/compatibility/active_record_patch.rb"],
        packages: ["devise-security"],
      },
    ],
    rubyFileTsOverrideGroups: [
      {
        reason: "The engine's `app/` files are ported under the package's own `app/` directory.",
        files: {
          "devise-security:devise/paranoid_verification_code_controller.rb": "app/controllers/devise/paranoid-verification-code-controller.ts",
          "devise-security:devise/password_expired_controller.rb": "app/controllers/devise/password-expired-controller.ts",
        },
      },
    ],
  },
} satisfies PackageParityConfig;
