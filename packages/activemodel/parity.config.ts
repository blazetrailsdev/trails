import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  units: [{ name: "activemodel", tsRoot: "packages/activemodel/lib", testRoot: "packages/activemodel/test/", privates: true, extraSurface: "rowless" }],
  exempt: { hookDefinition: "CONVERGEABLE hook-definitions-scored-in-the-rails-units", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    rubyFileTsOverrideGroups: [
      { reason: "`active_model.rb` opens the `ActiveModel` module itself; trails declares that module, its autoloads and its `eager_load!` in `namespaces.ts`.", files: { "activemodel:active_model.rb": "namespaces.ts" } },
      { reason: "`validations.rb` opens `Validations::ClassMethods` first, so `validates`, `validates!` and their two private helpers bucket under it. trails keeps all four in the file whose name Rails gives them.", files: { "activemodel:validations/validates.rb": "validations/validates.ts" } },
      {
        reason: "Likewise `HelperMethods`, whose first definition Rails puts in `validations/absence.rb`; trails keeps the module in the file whose name Rails gives it, which is what the kebab-case rule already produces.",
        files: { "activemodel:validations/helper_methods.rb": "validations/helper-methods.ts" },
      },
    ],
    arityOverrideGroups: [
      {
        reason:
          "`validates_size_of` is `alias_method :validates_size_of, :validates_length_of`, " +
          "so the Ruby extractor records the alias with zero positional params (the " +
          "alias definition carries no signature) while the TS port spells the real " +
          "`(attribute, options)` signature it forwards to.",
        names: ["validates_size_of"],
        rubyFiles: ["api.rb", "model.rb", "validations.rb", "validations/absence.rb"],
      },
      {
        reason: "`match?` is `delegate :match?, to: :@name` (forwards to String#match?), so the " + "Ruby extractor records the delegation with zero positional params while the TS " + "port spells the real `(pattern)` signature.",
        names: ["match?"],
        rubyFiles: ["naming.rb"],
      },
      {
        reason:
          "Static-host porting pattern (CLAUDE.md): these Rails instance/class methods " + "are ported as free functions taking the host class explicitly as a leading " + "`cls` param, so the TS arity is one higher than Rails. The receiver is the " + "definitional self, not a real extra argument.",
        names: ["apply_pending_attribute_modifications", "reset_default_attributes"],
        rubyFiles: ["attribute_registration.rb"],
      },
      {
        reason: "The real `parse_float` port is `parseFloatRails(num, precision, scale?)`, " + "bound to the validator via prototype assignment plus a `declare parseFloat` " + "type member; the by-name candidate pool only sees the zero-arg `declare` " + "form, not the implementation's arity.",
        names: ["parse_float"],
        rubyFiles: ["validations/numericality.rb"],
      },
    ],
  },
} satisfies PackageParityConfig;
