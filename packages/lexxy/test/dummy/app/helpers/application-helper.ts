import { ActionText } from "@blazetrails/actiontext";
import type { Content } from "@blazetrails/actiontext/content.js";
import { isBlank } from "@blazetrails/activesupport";
import { TopLevel } from "@blazetrails/ruby-compat";
import { Lexxy } from "../../../../lib/lexxy.js";

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    ApplicationHelper?: typeof ApplicationHelper;
  }
}

interface EditorAdapter {
  Editor: {
    TrixEditor: new () => {
      asEditable(fragment: unknown): { toHtml(): string };
      asCanonical(fragment: unknown): { toHtml(): string };
    };
  };
}

export const ApplicationHelper = {
  async toTrixHtml(
    richText: { body: Content | null; toPlainText(): Promise<string> } | null,
  ): Promise<string> {
    await richText?.toPlainText();
    if (isBlank(richText)) return "";

    const content = richText!.body;
    if (isBlank(content)) return "";

    if (Lexxy.isSupportsEditorAdapter()) {
      const trixEditor = new (ActionText as unknown as EditorAdapter).Editor.TrixEditor();
      const canonicalContent = await content!.renderAttachments(undefined, (attachment) =>
        (attachment as unknown as { toEditorAttachment(): never }).toEditorAttachment(),
      );
      const canonicalFragment = ActionText.Fragment!.wrap(canonicalContent.fragment);
      return trixEditor.asEditable(canonicalFragment).toHtml();
    } else {
      return content!.toTrixHtml();
    }
  },
};
TopLevel.ApplicationHelper = ApplicationHelper;
