import { ActionText } from "@blazetrails/actiontext";
import {
  FormBuilder as ActionViewFormBuilder,
  FormHelper as ActionViewFormHelper,
} from "@blazetrails/actionview/helpers/form-helper.js";
import { Tags } from "@blazetrails/actionview/namespaces.js";
import { OrderedOptions, onLoad, TopLevel } from "@blazetrails/activesupport";
import { Loofah } from "@blazetrails/html-sanitizer";
import {
  include,
  prepend,
  rbClearMethodCache,
  rbObjSingletonClass,
} from "@blazetrails/ruby-compat";
import { rbModDefineMethod, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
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

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _prependReopenable(target: { prototype: object }, mod: { prototype: object }): void {
  const methods = mod.prototype as Record<string, (...args: never[]) => unknown>;
  for (const name of Object.getOwnPropertyNames(methods)) {
    if (name !== "constructor") rbModDefineMethod(target, name, methods[name]);
  }
}

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);

    this.isolateNamespace(Lexxy);

    this.config.set("lexxy", new OrderedOptions());

    if (Lexxy.isSupportsEditorAdapter()) {
      this.initializer(
        "lexxy.action_text_editor",
        { before: "action_text.editors" },
        (app: Application) => {
          const actionText = app.config.actionText as unknown as {
            editors: Record<string, unknown>;
            editor: string;
          };
          actionText.editors["lexxy"] = {};
          actionText.editor = "lexxy";
        },
      );
    } else {
      this.config.lexxy.overrideActionTextDefaults = true;

      this.initializer("lexxy.initialize", (app: Application) => {
        app.config.toPrepare(() => {
          prepend(ActionText.TagHelper!, TagHelper);
          _prependReopenable(ActionViewFormHelper, FormHelper);
          prepend(ActionViewFormBuilder, FormBuilder);
          prepend(
            (Tags as unknown as { ActionText: { prototype: object } }).ActionText,
            ActionTextTag,
          );
          rbClearMethodCache();

          if (app.config.lexxy.overrideActionTextDefaults) Lexxy.overrideActionTextDefaults();
        });
      });
    }

    this.initializer("lexxy.attachable", (app: Application) => {
      app.config.toPrepare(() => {
        prepend(rbObjSingletonClass(ActionText.Attachable!), Attachable);
      });
    });

    this.initializer("lexxy.assets", function (this: TrailsEngine, app: Application) {
      if (rbObjRespondTo(TopLevel.Trails!.application!.config, "assets")) {
        const assets = app.config.get("assets") as { paths: unknown[] };
        assets.paths.push(this.root()!.join("app/assets/stylesheets"));
        assets.paths.push(this.root()!.join("app/javascript"));
      }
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
        const tagsHost = class {};
        include(tagsHost, ContentHelper);
        const defaultAllowedTags =
          new (tagsHost as unknown as typeof ContentHelper)().sanitizerAllowedTags();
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

        const attributesHost = class {};
        include(attributesHost, ContentHelper);
        const defaultAllowedAttributes =
          new (attributesHost as unknown as typeof ContentHelper)().sanitizerAllowedAttributes();
        ContentHelper.allowedAttributes = [
          ...defaultAllowedAttributes,
          "controls",
          "poster",
          "data-language",
          "style",
          "value",
          "start",
        ];

        Loofah.HTML5.SafeList.ALLOWED_CSS_FUNCTIONS.add("var");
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
