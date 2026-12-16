import {
  delegate,
  humanize,
  mattrAccessor,
  stringifyKeys,
  Tryable,
  type SafeBuffer,
} from "@blazetrails/activesupport";
import {
  FormBuilder as ActionViewFormBuilder,
  FormHelper as ActionViewFormHelper,
} from "@blazetrails/actionview/helpers/form-helper.js";
import { Base } from "@blazetrails/actionview/helpers/tags/base.js";
import { Placeholderable } from "@blazetrails/actionview/helpers/tags/placeholderable.js";
import { Translator } from "@blazetrails/actionview/helpers/tags/translator.js";
import { Tags } from "@blazetrails/actionview/namespaces.js";
import { ActionText as ActionTextNamespace } from "../../../action-text.js";
import { block as rbBlock, except, fetch, hashDelete } from "@blazetrails/ruby-compat/hash";
import { classModule, include, isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { isNil, rbModDefineMethod, TopLevel } from "@blazetrails/ruby-compat/object";

type Options = Record<string, unknown>;

type MainApp = {
  trailsDirectUploadsUrl(): unknown;
  trailsServiceBlobUrl(signedId: string, filename: string): unknown;
};

type TagHelperHost = {
  mainApp: MainApp;
  contentTag(name: string, content: unknown, options: Options): SafeBuffer;
  hiddenFieldTag(name: unknown, value: unknown, options: Options): SafeBuffer;
  capture(block: () => unknown): Promise<SafeBuffer | null>;
};

type RichTextareaHost = {
  richTextareaTag(
    name: unknown,
    value: unknown,
    options: Options,
    block?: () => unknown,
  ): Promise<SafeBuffer>;
};

export class TagHelper {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  declare static id: number;

  static {
    mattrAccessor.call(this, "id", { instanceAccessor: false, default: 0 });
  }

  /** @missingRailsArgs rails_service_blob_url — PERMANENT */
  async richTextareaTag(
    this: TagHelperHost,
    name: unknown,
    value: unknown = null,
    options: Options = {},
    block?: () => unknown,
  ): Promise<SafeBuffer> {
    if (isNil(value) && block !== undefined) value = await this.capture(block);
    options = { ...options };
    const form = hashDelete(options, "form");

    if (options["input"] == null || options["input"] === false)
      options["input"] = `trix_input_${(TagHelper.id += 1)}`;
    if (options["class"] == null || options["class"] === false) options["class"] = "trix-content";

    if (options["data"] == null || options["data"] === false) options["data"] = {};
    const data = options["data"] as Options;
    if (data["direct_upload_url"] == null || data["direct_upload_url"] === false) {
      data["direct_upload_url"] = this.mainApp.trailsDirectUploadsUrl();
    }
    if (data["blob_url_template"] == null || data["blob_url_template"] === false) {
      data["blob_url_template"] = this.mainApp.trailsServiceBlobUrl("::signed_id", "::filename");
    }

    const editorTag = this.contentTag("trix-editor", "", options);
    const trixHtml = await Tryable.try(value, "toTrixHtml");
    const inputTag = this.hiddenFieldTag(
      name,
      trixHtml != null && trixHtml !== false ? trixHtml : value,
      {
        id: options["input"],
        form,
      },
    );

    return inputTag.plus(editorTag);
  }

  declare richTextAreaTag: TagHelper["richTextareaTag"];
}

TagHelper.prototype.richTextAreaTag = TagHelper.prototype.richTextareaTag;

ActionTextNamespace.TagHelper = TagHelper;

export class ActionText extends Base {
  declare domId: (recordOrClass: unknown, prefix?: string | null) => string;

  /**
   * @inlinedFrom Lexxy::ActionTextTag#initialize lexxy/v0.9.24/lib/lexxy/action_text_tag.rb:3-7
   * @inlinedFrom ActionView::Helpers::Tags::Placeholderable#initialize rails/v8.1.4.1/actionview/lib/action_view/helpers/tags/placeholderable.rb:7-20
   * @inventedArm if — PERMANENT
   */
  constructor(
    objectName: unknown,
    methodName: unknown,
    templateObject: unknown,
    options: Options = {},
    block?: () => unknown,
  ) {
    super(objectName, methodName, templateObject, options);

    const tagValue = this._options["placeholder"];
    if (tagValue != null && tagValue !== false) {
      const isSymbol = typeof tagValue === "string" && tagValue.startsWith(":");
      let placeholder: unknown = typeof tagValue === "string" && !isSymbol ? tagValue : null;
      const methodAndValue =
        tagValue === true
          ? this._methodName
          : `${this._methodName}.${isSymbol ? tagValue.slice(1) : tagValue}`;

      placeholder ??= new Translator(this.object, this._objectName, methodAndValue, {
        scope: "helpers.placeholder",
      }).translate();
      placeholder ??= humanize(this._methodName);
      this._options["placeholder"] = placeholder;
    }

    const { Lexxy } = TopLevel;
    if (Lexxy !== undefined && isModuleIncluded(new.target, Lexxy.ActionTextTag)) {
      (this as this & { _block?: () => unknown })._block = block;
    }
  }

  override async render(block?: () => unknown): Promise<unknown> {
    const options = stringifyKeys(this._options);
    this.addDefaultNameAndField(options);
    if (this.object != null && this.object !== false) {
      if (options["input"] == null || options["input"] === false) {
        options["input"] = this.domId(
          this.object,
          [options["id"], "trix_input"].filter((x) => x != null).join("_"),
        );
      }
    }
    const htmlTag = await (this._templateObject as unknown as RichTextareaHost).richTextareaTag(
      hashDelete(options, "name"),
      fetch(
        options,
        "value",
        rbBlock(() => this.value()),
      ),
      except(options, "value"),
      block,
    );
    return this.errorWrapping(htmlTag);
  }
}

include(ActionText, Placeholderable);
delegate.call(ActionText.prototype, "domId", { to: "::ActionView::RecordIdentifier" });

(Tags as unknown as { ActionText: typeof ActionText }).ActionText = ActionText;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Lexxy?: { ActionTextTag: object };
  }
}

type FormBuilderHost = {
  _template: {
    richTextarea(
      objectName: unknown,
      method: unknown,
      options: Options,
      block?: () => unknown,
    ): Promise<unknown>;
  };
  objectName: unknown;
  objectifyOptions(options: Options): Options;
};

export class FormHelper {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  richTextarea(
    objectName: unknown,
    method: unknown,
    options: Options = {},
    block?: () => unknown,
  ): Promise<unknown> {
    return new (Tags as unknown as { ActionText: typeof ActionText }).ActionText(
      objectName,
      method,
      this,
      options,
    ).render(block);
  }

  declare richTextArea: FormHelper["richTextarea"];
}

FormHelper.prototype.richTextArea = FormHelper.prototype.richTextarea;
rbModDefineMethod(ActionViewFormHelper, "richTextarea", FormHelper.prototype.richTextarea);
rbModDefineMethod(ActionViewFormHelper, "richTextArea", FormHelper.prototype.richTextArea);

export class FormBuilder {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  richTextarea(
    this: FormBuilderHost,
    method: unknown,
    options: Options = {},
    block?: () => unknown,
  ): Promise<unknown> {
    return this._template.richTextarea(
      this.objectName,
      method,
      this.objectifyOptions(options),
      block,
    );
  }

  declare richTextArea: FormBuilder["richTextarea"];
}

FormBuilder.prototype.richTextArea = FormBuilder.prototype.richTextarea;
rbModDefineMethod(ActionViewFormBuilder, "richTextarea", FormBuilder.prototype.richTextarea);
rbModDefineMethod(ActionViewFormBuilder, "richTextArea", FormBuilder.prototype.richTextArea);
