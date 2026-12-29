import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Tags } from "../../namespaces.js";
import {
  SafeBuffer,
  humanize,
  isPlainObject,
  isPresent,
  stringifyKeys,
  underscore,
} from "@blazetrails/activesupport";
import { hashDelete } from "@blazetrails/ruby-compat/hash";

import { Base } from "./base.js";
import { Translator } from "./translator.js";

export class LabelBuilder {
  readonly object: unknown;
  private _templateObject: unknown;
  private _objectName: string;
  private _methodName: string;
  private _tagValue: unknown;

  constructor(
    templateObject: unknown,
    objectName: string,
    methodName: string,
    object: unknown,
    tagValue: unknown,
  ) {
    this._templateObject = templateObject;
    this._objectName = objectName;
    this._methodName = methodName;
    this.object = object;
    this._tagValue = tagValue;
  }

  translation(): unknown {
    const methodAndValue = isPresent(this._tagValue)
      ? `${this._methodName}.${this._tagValue}`
      : this._methodName;

    let content: unknown;
    content ??= new Translator(this.object, this._objectName, methodAndValue, {
      scope: "helpers.label",
    }).translate();
    const methodName = this._methodName.replace(/\b[^\W_]+\b/g, (word) => underscore(word));
    content ??= humanize(methodName);

    return content;
  }

  toString(): string {
    return rbObjAsString(this.translation());
  }
}

export class Label extends Base {
  static LabelBuilder = LabelBuilder;

  private _content: unknown;

  constructor(
    objectName: unknown,
    methodName: unknown,
    templateObject: unknown,
    contentOrOptions: unknown = null,
    options: Record<string, unknown> | null = null,
  ) {
    options ??= {};

    let content: unknown;
    const contentIsOptions = isPlainObject(contentOrOptions);
    if (contentIsOptions) {
      Object.assign(options, contentOrOptions as Record<string, unknown>);
      content = null;
    } else {
      content = contentOrOptions;
    }

    super(objectName, methodName, templateObject, options);
    this._content = content;
  }

  /**
   * @inventedArm if — CONVERGEABLE helper-async-block-promise-arms
   * @inventedArm then — CONVERGEABLE helper-async-block-promise-arms
   */
  override render(block?: (builder: LabelBuilder) => unknown): unknown {
    const options = stringifyKeys(this._options);
    const tagValue = hashDelete(options, "value");

    this.addDefaultNameAndFieldForValue(tagValue, options, "for");
    delete options["index"];
    delete options["name"];
    delete options["namespace"];

    const builder = new LabelBuilder(
      this._templateObject,
      this._objectName,
      this._methodName,
      this.object,
      tagValue,
    );

    let content: unknown;
    if (block !== undefined) {
      content = this._templateObject.capture(block, builder);
    } else if (isPresent(this._content)) {
      content = this._content instanceof SafeBuffer ? this._content : rbObjAsString(this._content);
    } else {
      content = this.renderComponent(builder);
    }

    if (content instanceof Promise) {
      return content.then((content) => this.labelTag(options["for"], content, options));
    }
    return this.labelTag(options["for"], content, options);
  }

  private renderComponent(builder: LabelBuilder): unknown {
    return builder.translation();
  }
}

Tags.Label = Label;
