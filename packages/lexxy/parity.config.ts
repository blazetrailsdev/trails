import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "lexxy", version: "v0.9.24" }],
  units: [{ name: "lexxy", tsRoot: "packages/lexxy/lib", testRoot: "packages/lexxy/test/" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [
    {
      pattern: "action_text/editor/lexxy_editor.rb",
      package: "lexxy",
      reason: "Lexxy.supports_editor_adapter? arm: ActionText::Editor (rails/rails#56926) is not in vendored Rails 8.1.4.1, so lexxy.rb takes the helper-prepend fallback",
    },
  ],
} satisfies PackageParityConfig;
