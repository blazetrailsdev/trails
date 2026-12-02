import { ActionText } from "@blazetrails/actiontext";
import {
  FormBuilder as ActionViewFormBuilder,
  FormHelper as ActionViewFormHelper,
} from "@blazetrails/actionview/helpers/form-helper.js";
import { Tags } from "@blazetrails/actionview/namespaces.js";
import { OrderedOptions, onLoad } from "@blazetrails/activesupport";
import { prepend, rbClearMethodCache, rbObjSingletonClass } from "@blazetrails/ruby-compat";
import type { Application } from "@blazetrails/trailties";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { BlobWithPreviewUrl } from "../active-storage/blob-with-preview-url.js";
import { Lexxy } from "../lexxy.js";
import { ActionTextTag } from "./action-text-tag.js";
import { Attachable } from "./attachable.js";
import { FormBuilder } from "./form-builder.js";
import type { FormBuilder as LexxyFormBuilder } from "./form-builder.js";
import { FormHelper } from "./form-helper.js";
import { TagHelper } from "./rich-text-area-tag.js";

declare module "@blazetrails/trailties/trailtie/configuration" {
  interface Configuration {
    lexxy: OrderedOptions & { overrideActionTextDefaults?: boolean };
  }
}

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);

    this.isolateNamespace(Lexxy);

    this.config.set("lexxy", new OrderedOptions());

    this.config.lexxy.overrideActionTextDefaults = true;

    this.initializer("lexxy.initialize", (app: Application) => {
      app.config.toPrepare(() => {
        prepend(ActionText.TagHelper!, TagHelper);
        Lexxy._reopen(ActionViewFormHelper, FormHelper, ActionViewFormHelper._includers);
        prepend(ActionViewFormBuilder, FormBuilder);
        prepend(
          (Tags as unknown as { ActionText: { prototype: object } }).ActionText,
          ActionTextTag,
        );
        rbClearMethodCache();

        if (app.config.lexxy.overrideActionTextDefaults) Lexxy.overrideActionTextDefaults();
      });
    });

    this.initializer("lexxy.attachable", (app: Application) => {
      app.config.toPrepare(() => {
        prepend(rbObjSingletonClass(ActionText.Attachable!), Attachable);
      });
    });

    this.initializer("lexxy.sanitization", () => {
      onLoad("action_text_content", () => {
        const ContentHelper = ActionText.ContentHelper as unknown as {
          new (): {
            sanitizerAllowedTags(): Iterable<string>;
            sanitizerAllowedAttributes(): Iterable<string>;
          };
          allowedTags: string[] | null;
          allowedAttributes: string[] | null;
        };
        const defaultAllowedTags = new (class extends ContentHelper {})().sanitizerAllowedTags();
        ContentHelper.allowedTags = [
          ...defaultAllowedTags,
          "video",
          "audio",
          "source",
          "embed",
          "table",
          "tbody",
          "tr",
          "th",
          "td",
        ];

        const defaultAllowedAttributes =
          new (class extends ContentHelper {})().sanitizerAllowedAttributes();
        ContentHelper.allowedAttributes = [
          ...defaultAllowedAttributes,
          "controls",
          "poster",
          "data-language",
          "style",
          "value",
          "start",
        ];
      });
    });

    this.initializer("lexxy.blob_with_preview", () => {
      onLoad("active_storage_blob", function (this: { prototype: object }) {
        prepend(this, BlobWithPreviewUrl);
      });
    });
  }
}

declare module "@blazetrails/actionview/helpers/form-helper.js" {
  interface FormBuilder {
    richTextarea: OmitThisParameter<LexxyFormBuilder["lexxyRichTextarea"]>;
    richTextArea: OmitThisParameter<LexxyFormBuilder["lexxyRichTextarea"]>;
    lexxyRichTextarea: OmitThisParameter<LexxyFormBuilder["lexxyRichTextarea"]>;
  }
}
