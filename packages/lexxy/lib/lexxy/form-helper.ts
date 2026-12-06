import { classModule } from "@blazetrails/ruby-compat";
import { ActionText as TagsActionText } from "@blazetrails/actiontext/app/helpers/action-text/tag-helper.js";
import "./action-text-tag.js";

type Options = Record<string, unknown>;

export class FormHelper {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  lexxyRichTextarea(
    objectName: unknown,
    method: unknown,
    options: Options = {},
    block?: () => unknown,
  ): Promise<unknown> {
    return new TagsActionText(objectName, method, this, options, block).lexxyRender();
  }

  declare lexxyRichTextArea: FormHelper["lexxyRichTextarea"];
}

FormHelper.prototype.lexxyRichTextArea = FormHelper.prototype.lexxyRichTextarea;
