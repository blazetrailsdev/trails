import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "did_you_mean", version: "v1.6.3" }],
  units: [{ name: "did-you-mean", tsRoot: "packages/did-you-mean/lib", testRoot: "packages/did-you-mean/test/", privates: true, extraSurface: "rowless" }],
  exempt: { inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [
    {
      package: "did-you-mean",
      pattern: "spell_checkers/key_error_checker.rb",
      testFile: "spell_checking/test_key_name_check.rb",
      reason: "Suggests Hash/ENV keys on Ruby KeyError. JS Map/object access doesn't raise.",
    },
    {
      package: "did-you-mean",
      pattern: "spell_checkers/method_name_checker.rb",
      testFile: "spell_checking/test_method_name_check.rb",
      reason: "Suggests method names on Ruby NoMethodError using receiver.methods. " + "JS has no NoMethodError; undefined property access returns undefined.",
    },
    {
      package: "did-you-mean",
      pattern: "spell_checkers/pattern_key_name_checker.rb",
      testFile: "spell_checking/test_pattern_key_name_check.rb",
      reason: "Suggests keys on Ruby NoMatchingPatternKeyError (one-liner pattern matching). " + "No JS equivalent.",
    },
    {
      package: "did-you-mean",
      pattern: "spell_checkers/require_path_checker.rb",
      testFile: "spell_checking/test_require_path_check.rb",
      reason: "Suggests $LOAD_PATH targets on Ruby LoadError. JS module resolution is " + "engine-handled and doesn't surface this kind of typo suggestion.",
    },
    {
      package: "did-you-mean",
      pattern: "tree_spell_checker.rb",
      testFile: "test_tree_spell_checker.rb",
      reason: "Path-segment spell checker used by Rails::TestUnit::InvalidTestError to " + "suggest test file paths. Pre-1.0 scope: trails doesn't yet port " + "`bin/rails test` runner wiring, and the algorithm has no other consumer " + "in the call sites we target.",
    },
    {
      testFile: "spell_checking/test_variable_name_check.rb",
      className: "VariableNameCheckTest",
      tests: ["corrections include local variable name", "corrections include class variable name", "exclude duplicates with same name"],
      reason: "Read the raising frame's local variables, class variables, or `eval` against a `binding` " + "(`variable_name_checker.rb:70,75-76`); out of scope by operator ruling on 2026-12-07 (trails#11229).",
    },
  ],
} satisfies PackageParityConfig;
