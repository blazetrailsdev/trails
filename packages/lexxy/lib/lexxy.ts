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

type Methods = Record<string, (...args: never[]) => unknown>;

export const Lexxy = {
  name: "Lexxy",
  VERSION,
  ActionTextTag,

  isSupportsEditorAdapter(): boolean {
    return "Editor" in ActionText;
  },

  overrideActionTextDefaults(): void {
    const TagHelper = ActionText.TagHelper! as unknown as { prototype: Methods };
    rbModDefineMethod(TagHelper, "richTextareaTag", TagHelper.prototype.lexxyRichTextareaTag);
    rbModDefineMethod(TagHelper, "richTextAreaTag", TagHelper.prototype.lexxyRichTextareaTag);

    const FormHelper = ActionViewFormHelper as unknown as { prototype: Methods };
    rbModDefineMethod(FormHelper, "richTextarea", FormHelper.prototype.lexxyRichTextarea);
    rbModDefineMethod(FormHelper, "richTextArea", FormHelper.prototype.lexxyRichTextarea);

    const FormBuilder = ActionViewFormBuilder as unknown as { prototype: Methods };
    rbModDefineMethod(FormBuilder, "richTextarea", FormBuilder.prototype.lexxyRichTextarea);
    rbModDefineMethod(FormBuilder, "richTextArea", FormBuilder.prototype.lexxyRichTextarea);

    const TagsActionText = (Tags as unknown as { ActionText: { prototype: Methods } }).ActionText;
    rbModDefineMethod(TagsActionText, "render", TagsActionText.prototype.lexxyRender);
    rbClearMethodCache();
  },
};

TopLevel.Lexxy = Lexxy;
