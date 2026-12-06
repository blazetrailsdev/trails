import {
  htmlSafe,
  kernelArray as Array,
  stringifyKeys,
  type SafeBuffer,
} from "@blazetrails/activesupport";
import { defineModule } from "@blazetrails/ruby-compat/include";
import { fetch, slice } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";

export interface CollectionTemplateObject {
  label(
    objectName: unknown,
    method: unknown,
    contentOrOptions?: unknown,
    options?: Record<string, unknown> | null,
    block?: () => unknown,
  ): SafeBuffer;
  checkbox(
    objectName: unknown,
    method: unknown,
    options?: Record<string, unknown>,
    checkedValue?: unknown,
    uncheckedValue?: unknown,
  ): SafeBuffer;
  radioButton(
    objectName: unknown,
    method: unknown,
    tagValue: unknown,
    options?: Record<string, unknown>,
  ): SafeBuffer;
  capture(block: (builder: Builder) => unknown, builder: Builder): SafeBuffer;
  hiddenFieldTag(name: unknown, value?: unknown, options?: Record<string, unknown>): SafeBuffer;
}

export class Builder {
  object: unknown;
  text: unknown;
  value: unknown;
  protected templateObject: CollectionTemplateObject;
  protected objectName: unknown;
  protected methodName: unknown;
  protected _sanitizedAttributeName: string;
  protected inputHtmlOptions: Record<string, unknown>;

  constructor(
    templateObject: CollectionTemplateObject,
    objectName: unknown,
    methodName: unknown,
    object: unknown,
    sanitizedAttributeName: string,
    text: unknown,
    value: unknown,
    inputHtmlOptions: Record<string, unknown>,
  ) {
    this.templateObject = templateObject;
    this.objectName = objectName;
    this.methodName = methodName;
    this.object = object;
    this._sanitizedAttributeName = sanitizedAttributeName;
    this.text = text;
    this.value = value;
    this.inputHtmlOptions = inputHtmlOptions;
  }

  label(labelHtmlOptions: Record<string, unknown> = {}, block?: () => unknown): SafeBuffer {
    const htmlOptions = {
      ...slice(this.inputHtmlOptions, "index", "namespace"),
      ...labelHtmlOptions,
    };
    if (this.inputHtmlOptions["id"] != null && this.inputHtmlOptions["id"] !== false) {
      htmlOptions["for"] ??= this.inputHtmlOptions["id"];
    }

    return this.templateObject.label(
      this.objectName,
      this._sanitizedAttributeName,
      this.text,
      htmlOptions,
      block,
    );
  }
}

interface CollectionHelpersHost {
  object: unknown;
  /** @internal */
  templateObject: CollectionTemplateObject;
  /** @internal */
  objectName: string;
  /** @internal */
  methodName: string;
  options: Record<string, unknown>;
  /** @internal */
  collection: Iterable<unknown>;
  /** @internal */
  valueMethod: unknown;
  /** @internal */
  textMethod: unknown;
  /** @internal */
  htmlOptions: Record<string, unknown>;
  sanitizedMethodName(): string;
  sanitizedValue(value: unknown): string;
  tagName(multiple?: unknown, index?: unknown): string;
  valueForCollection(item: unknown, value: unknown): unknown;
  optionHtmlAttributes(element: unknown): Record<string, unknown>;
  renderComponent(builder: Builder): SafeBuffer;
  instantiateBuilder(
    builderClass: typeof Builder,
    item: unknown,
    value: unknown,
    text: unknown,
    htmlOptions: Record<string, unknown>,
  ): Builder;
  defaultHtmlOptionsForCollection(item: unknown, value: unknown): Record<string, unknown>;
  sanitizeAttributeName(value: unknown): string;
  renderCollection(
    block: (
      item: unknown,
      value: unknown,
      text: unknown,
      defaultHtmlOptions: Record<string, unknown>,
    ) => unknown,
  ): SafeBuffer;
  hiddenField(): SafeBuffer;
  hiddenFieldName(): string;
}

export const CollectionHelpers = defineModule(
  {},
  {},
  {
    /** @internal */
    instantiateBuilder(
      this: CollectionHelpersHost,
      builderClass: typeof Builder,
      item: unknown,
      value: unknown,
      text: unknown,
      htmlOptions: Record<string, unknown>,
    ): Builder {
      return new builderClass(
        this.templateObject,
        this.objectName,
        this.methodName,
        item,
        this.sanitizeAttributeName(value),
        text,
        value,
        htmlOptions,
      );
    },

    /** @internal */
    defaultHtmlOptionsForCollection(
      this: CollectionHelpersHost,
      item: unknown,
      value: unknown,
    ): Record<string, unknown> {
      const htmlOptions = { ...this.htmlOptions };

      for (const option of ["checked", "selected", "disabled", "readonly"]) {
        const currentValue = this.options[option];
        if (currentValue == null) continue;

        const accept = rbObjRespondTo(currentValue, "call")
          ? (currentValue as (item: unknown) => unknown)(item)
          : Array(currentValue)
              .map((v) => rbObjAsString(v))
              .includes(rbObjAsString(value));

        if (rtest(accept)) {
          htmlOptions[option] = true;
        } else if (option === "checked") {
          htmlOptions[option] = false;
        }
      }

      htmlOptions["object"] = this.object;
      return htmlOptions;
    },

    /** @internal */
    sanitizeAttributeName(this: CollectionHelpersHost, value: unknown): string {
      return `${this.sanitizedMethodName()}_${this.sanitizedValue(value)}`;
    },

    /**
     * @internal
     * @missingRailsArgs join — PERMANENT
     * @inventedArm if — CONVERGEABLE output-buffer-capture-async-block-converge
     * @inventedArm then — CONVERGEABLE output-buffer-capture-async-block-converge
     */
    renderCollection(
      this: CollectionHelpersHost,
      block: (
        item: unknown,
        value: unknown,
        text: unknown,
        defaultHtmlOptions: Record<string, unknown>,
      ) => unknown,
    ): SafeBuffer | Promise<SafeBuffer> {
      const rendered = globalThis.Array.from(this.collection, (item) => {
        const value = this.valueForCollection(item, this.valueMethod);
        const text = this.valueForCollection(item, this.textMethod);
        const defaultHtmlOptions = this.defaultHtmlOptionsForCollection(item, value);
        const additionalHtmlOptions = this.optionHtmlAttributes(item);

        return block(item, value, text, { ...defaultHtmlOptions, ...additionalHtmlOptions });
      });
      if (rendered.some((part) => part instanceof Promise)) {
        return Promise.all(rendered).then((parts) => htmlSafe(parts.join("")));
      }
      return htmlSafe(rendered.join(""));
    },

    /**
     * @internal
     * @inventedArm if — CONVERGEABLE output-buffer-capture-async-block-converge
     * @inventedArm then — CONVERGEABLE output-buffer-capture-async-block-converge
     */
    renderCollectionFor(
      this: CollectionHelpersHost,
      builderClass: typeof Builder,
      block?: (builder: Builder) => unknown,
    ): SafeBuffer | Promise<SafeBuffer> {
      const options = stringifyKeys(this.options);
      const renderedCollection = this.renderCollection((item, value, text, defaultHtmlOptions) => {
        const builder = this.instantiateBuilder(
          builderClass,
          item,
          value,
          text,
          defaultHtmlOptions,
        );

        if (block) {
          return this.templateObject.capture(block, builder);
        } else {
          return this.renderComponent(builder);
        }
      });

      if (renderedCollection instanceof Promise) {
        return renderedCollection.then((rendered) =>
          rtest(fetch<unknown>(options, "includeHidden", true))
            ? this.hiddenField().plus(rendered)
            : rendered,
        );
      }
      if (rtest(fetch<unknown>(options, "includeHidden", true))) {
        return this.hiddenField().plus(renderedCollection);
      } else {
        return renderedCollection;
      }
    },

    /** @internal */
    hiddenField(this: CollectionHelpersHost): SafeBuffer {
      const hiddenName = rtest(this.htmlOptions["name"])
        ? this.htmlOptions["name"]
        : this.hiddenFieldName();
      const options = { id: null, form: this.htmlOptions["form"] };
      return this.templateObject.hiddenFieldTag(hiddenName, "", options);
    },

    /** @internal */
    hiddenFieldName(this: CollectionHelpersHost): string {
      return `${this.tagName(false, this.options["index"])}`;
    },
  },
);
