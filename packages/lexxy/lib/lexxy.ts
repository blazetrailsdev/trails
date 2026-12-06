import { ActionText } from "@blazetrails/actiontext";
import {
  FormBuilder as ActionViewFormBuilder,
  FormHelper as ActionViewFormHelper,
} from "@blazetrails/actionview/helpers/form-helper.js";
import { Tags } from "@blazetrails/actionview/namespaces.js";
import { rbClearMethodCache } from "@blazetrails/ruby-compat";
import { rbModDefineMethod, TopLevel } from "@blazetrails/ruby-compat/object";
import { ActionTextTag } from "./lexxy/action-text-tag.js";
import { VERSION } from "./lexxy/version.js";
import "./constants.generated.js";

type Proto = Record<string, unknown>;

function alias(target: { prototype: object }, pairs: [string, string][]): void {
  const proto = target.prototype as Proto;
  for (const [newName, oldName] of pairs) {
    rbModDefineMethod(target, newName, proto[oldName] as (...args: never[]) => unknown);
  }
}

export const Lexxy = {
  name: "Lexxy",
  VERSION,
  ActionTextTag,

  isSupportsEditorAdapter(): boolean {
    return false;
  },

  overrideActionTextDefaults(): void {
    alias(ActionText.TagHelper!, [
      ["richTextareaTag", "lexxyRichTextareaTag"],
      ["richTextAreaTag", "lexxyRichTextareaTag"],
    ]);

    alias(ActionViewFormHelper, [
      ["richTextarea", "lexxyRichTextarea"],
      ["richTextArea", "lexxyRichTextarea"],
    ]);

    alias(ActionViewFormBuilder, [
      ["richTextarea", "lexxyRichTextarea"],
      ["richTextArea", "lexxyRichTextarea"],
    ]);

    alias((Tags as unknown as { ActionText: { prototype: object } }).ActionText, [
      ["render", "lexxyRender"],
    ]);
    rbClearMethodCache();
  },

  /** @internal */
  _reopen(target: { prototype: object }, mod: { prototype: object }): void {
    for (const n of Object.getOwnPropertyNames(mod.prototype)) {
      if (n !== "constructor") {
        rbModDefineMethod(target, n, (mod.prototype as Proto)[n] as (...args: never[]) => unknown);
      }
    }
  },
};

TopLevel.Lexxy = Lexxy;
