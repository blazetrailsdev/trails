import type { UnportedFile } from "../../parity/lib/unported-files/types.js";

export const LEXXY_UNPORTED_FILES: UnportedFile[] = [
  {
    pattern: "action_text/editor/lexxy_editor.rb",
    package: "lexxy",
    reason:
      "Lexxy.supports_editor_adapter? arm: ActionText::Editor (rails/rails#56926) is not in vendored Rails 8.0.5.2, so lexxy.rb takes the helper-prepend fallback",
  },
];
