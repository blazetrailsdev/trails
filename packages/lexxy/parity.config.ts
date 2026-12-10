import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "lexxy", version: "v0.9.24" }],
  units: [{ name: "lexxy", tsRoot: "packages/lexxy/lib", testRoot: "packages/lexxy/test/" }],
  unportedFiles: [
    {
      pattern: "action_text/editor/lexxy_editor.rb",
      package: "lexxy",
      reason: "Lexxy.supports_editor_adapter? arm: ActionText::Editor (rails/rails#56926) is not in vendored Rails 8.1.4.1, so lexxy.rb takes the helper-prepend fallback",
    },
  ],
} satisfies PackageParityConfig;
