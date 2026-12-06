import { Tags } from "../../namespaces.js";
import {
  SafeBuffer,
  humanize,
  isPlainObject,
  isPresent,
  stringifyKeys,
} from "@blazetrails/activesupport";
import { hashDelete } from "@blazetrails/ruby-compat/hash";

import { Base } from "./base.js";
import { Translator } from "./translator.js";

export class LabelBuilder {
  readonly object: unknown;
  private templateObject: unknown;
  private objectName: string;
  private methodName: string;
  private tagValue: unknown;

  constructor(
    templateObject: unknown,
    objectName: string,
    methodName: string,
    object: unknown,
    tagValue: unknown,
  ) {
    this.templateObject = templateObject;
    this.objectName = objectName;
    this.methodName = methodName;
    this.object = object;
    this.tagValue = tagValue;
  }

  translation(): unknown {
    const methodAndValue = isPresent(this.tagValue)
      ? `${this.methodName}.${this.tagValue}`
      : this.methodName;

    let content: unknown;
    content ??= new Translator(this.object, this.objectName, methodAndValue, {
      scope: "helpers.label",
    }).translate();
    content ??= humanize(this.methodName);

    return content;
  }

  toString(): string {
    return String(this.translation());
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
   * @inventedArm if — CONVERGEABLE output-buffer-capture-async-block-converge
   * @inventedArm then — CONVERGEABLE output-buffer-capture-async-block-converge
   */
  override render(block?: (builder: LabelBuilder) => unknown): unknown {
    const options = stringifyKeys(this.options);
    const tagValue = hashDelete(options, "value");

    this.addDefaultNameAndFieldForValue(tagValue, options, "for");
    delete options["index"];
    delete options["name"];
    delete options["namespace"];

    const builder = new LabelBuilder(
      this.templateObject,
      this.objectName,
      this.methodName,
      this.object,
      tagValue,
    );

    let content: unknown;
    if (block !== undefined) {
      content = this.templateObject.capture(block, builder);
    } else if (isPresent(this._content)) {
      content = this._content instanceof SafeBuffer ? this._content : String(this._content);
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
