import { classModule } from "@blazetrails/ruby-compat";
import { Tags } from "@blazetrails/actionview/namespaces.js";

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
    const ActionText = (
      Tags as unknown as {
        ActionText: new (...args: unknown[]) => { lexxyRender(): Promise<unknown> };
      }
    ).ActionText;
    return new ActionText(objectName, method, this, options, block).lexxyRender();
  }

  declare lexxyRichTextArea: FormHelper["lexxyRichTextarea"];
}

FormHelper.prototype.lexxyRichTextArea = FormHelper.prototype.lexxyRichTextarea;
