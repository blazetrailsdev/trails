import { ActionText } from "@blazetrails/actiontext";
import {
  FormBuilder as ActionViewFormBuilder,
  FormHelper as ActionViewFormHelper,
} from "@blazetrails/actionview/helpers/form-helper.js";
import { Tags } from "@blazetrails/actionview/namespaces.js";
import { include, rbClearMethodCache } from "@blazetrails/ruby-compat";
import { VERSION } from "./lexxy/version.js";

type Proto = Record<string, unknown>;

function alias(
  target: { prototype: object },
  pairs: [string, string][],
  includers?: Set<WeakRef<object>>,
): void {
  const proto = target.prototype as Proto;
  const members = Object.fromEntries(pairs.map(([newName, oldName]) => [newName, proto[oldName]]));
  if (includers) {
    for (const ref of includers) {
      const copy = ref.deref() as Proto | undefined;
      if (!copy) {
        includers.delete(ref);
        continue;
      }
      Object.assign(copy, members);
    }
  }
  Object.assign(proto, members);
}

export const Lexxy = {
  name: "Lexxy",
  VERSION,

  isSupportsEditorAdapter(): boolean {
    return false;
  },

  overrideActionTextDefaults(): void {
    alias(ActionText.TagHelper!, [
      ["richTextareaTag", "lexxyRichTextareaTag"],
      ["richTextAreaTag", "lexxyRichTextareaTag"],
    ]);

    alias(
      ActionViewFormHelper,
      [
        ["richTextarea", "lexxyRichTextarea"],
        ["richTextArea", "lexxyRichTextarea"],
      ],
      ActionViewFormHelper._includers,
    );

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
  _reopen(
    target: { prototype: object },
    mod: { prototype: object },
    includers: Set<WeakRef<object>>,
  ): void {
    const members = Object.fromEntries(
      Object.getOwnPropertyNames(mod.prototype)
        .filter((n) => n !== "constructor")
        .map((n) => [n, (mod.prototype as Proto)[n]]),
    );
    for (const ref of includers) {
      const copy = ref.deref() as Proto | undefined;
      if (copy) Object.assign(copy, members);
      else includers.delete(ref);
    }
    include(target, mod);
  },
};
