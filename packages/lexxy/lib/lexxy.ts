import { ActionText } from "@blazetrails/actiontext";
import {
  FormBuilder as ActionViewFormBuilder,
  FormHelper as ActionViewFormHelper,
} from "@blazetrails/actionview/helpers/form-helper.js";
import { ActionText as TagsActionText } from "@blazetrails/actiontext/app/helpers/action-text/tag-helper.js";
import { FormBuilder } from "./lexxy/form-builder.js";
import { FormHelper } from "./lexxy/form-helper.js";
import { TagHelper } from "./lexxy/rich-text-area-tag.js";
import { rbClearMethodCache } from "@blazetrails/ruby-compat";
import { rbModDefineMethod, TopLevel } from "@blazetrails/ruby-compat/object";
import { ActionTextTag } from "./lexxy/action-text-tag.js";
import { VERSION } from "./lexxy/version.js";
import "./constants.generated.js";

export const Lexxy = {
  name: "Lexxy",
  VERSION,
  ActionTextTag,
  FormBuilder,
  FormHelper,
  TagHelper,

  isSupportsEditorAdapter(): boolean {
    return "Editor" in ActionText;
  },

  overrideActionTextDefaults(): void {
    rbModDefineMethod(
      ActionText.TagHelper!,
      "richTextareaTag",
      TagHelper.prototype.lexxyRichTextareaTag,
    );
    rbModDefineMethod(
      ActionText.TagHelper!,
      "richTextAreaTag",
      TagHelper.prototype.lexxyRichTextareaTag,
    );

    rbModDefineMethod(ActionViewFormHelper, "richTextarea", FormHelper.prototype.lexxyRichTextarea);
    rbModDefineMethod(ActionViewFormHelper, "richTextArea", FormHelper.prototype.lexxyRichTextarea);

    rbModDefineMethod(
      ActionViewFormBuilder,
      "richTextarea",
      FormBuilder.prototype.lexxyRichTextarea,
    );
    rbModDefineMethod(
      ActionViewFormBuilder,
      "richTextArea",
      FormBuilder.prototype.lexxyRichTextarea,
    );

    rbModDefineMethod(TagsActionText, "render", ActionTextTag.prototype.lexxyRender);
    rbClearMethodCache();
  },
};

TopLevel.Lexxy = Lexxy;
