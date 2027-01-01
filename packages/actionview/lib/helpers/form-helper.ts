import {
  CodeGenerator,
  I18n,
  SafeBuffer,
  attrInternal,
  classAttribute,
  constantize,
  cattrAccessor,
  demodulize,
  extractOptionsBang,
  humanize,
  isBlank,
  isExtractableOptions,
  isPlainObject,
  isPresent,
  onLoad,
  presence,
  reverseMergeBang,
  toParam,
  underscore,
  Concern,
  extend,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { block as rbBlock, Hash, fetch, hashDelete, slice } from "@blazetrails/ruby-compat/hash";
import { rbFSend, rbInspect, rbObjRespondTo, rbObjAsString } from "@blazetrails/ruby-compat/object";
import type { Range } from "@blazetrails/ruby-compat/range";
import {
  classModule,
  include,
  rbClearMethodCache,
  reopenable,
} from "@blazetrails/ruby-compat/include";

import { ModelNaming, convertToModel, modelNameFromRecordOrClass } from "../model-naming.js";
export { convertToModel, modelNameFromRecordOrClass } from "../model-naming.js";
import { RecordIdentifier, domClass, domId } from "../record-identifier.js";
export { domClass, domId } from "../record-identifier.js";
import { ActionView } from "../namespaces.js";
import { capture, type CaptureHelperHost } from "./capture-helper.js";
import {
  buttonTag,
  convertDirectUploadOptionToUrl,
  embedAuthenticityTokenInRemoteForms,
  formTagHtml,
  formTagWithBody,
  htmlOptionsForForm,
  type FormTagHelperHost,
  type FormTagOptions,
  FormTagHelper,
} from "./form-tag-helper.js";
import { CheckBox } from "./tags/check-box.js";
import { FileField } from "./tags/file-field.js";
import { Label, type LabelBuilder } from "./tags/label.js";
import { RadioButton } from "./tags/radio-button.js";
import { PasswordField } from "./tags/password-field.js";
import { HiddenField } from "./tags/hidden-field.js";
import type { select } from "./form-options-helper.js";
import { TextArea } from "./tags/text-area.js";
import { ColorField } from "./tags/color-field.js";
import { TelField } from "./tags/tel-field.js";
import { DateField } from "./tags/date-field.js";
import { TimeField } from "./tags/time-field.js";
import { DatetimeLocalField } from "./tags/datetime-local-field.js";
import { MonthField } from "./tags/month-field.js";
import { WeekField } from "./tags/week-field.js";
import { UrlField } from "./tags/url-field.js";
import { EmailField } from "./tags/email-field.js";
import { NumberField } from "./tags/number-field.js";
import { RangeField } from "./tags/range-field.js";
import { SearchField } from "./tags/search-field.js";
import { TextField } from "./tags/text-field.js";
import type { HtmlAttributes } from "./tag-helper.js";
import { UrlHelper, type HttpMethod, type UrlForTarget } from "./url-helper.js";

const __FILE__ = import.meta.url;
const __LINE__ = 0;

export interface FormHelperHost extends FormTagHelperHost, CaptureHelperHost {
  fieldsFor: typeof fieldsFor;
  hiddenField: typeof hiddenField;
  fileField: typeof fileField;
  select?: typeof select;
  checkbox: typeof checkbox;
  radioButton: typeof radioButton;
  buttonTag: typeof buttonTag;
  label: typeof label;
  _objectForFormBuilder: typeof _objectForFormBuilder;
  defaultFormBuilder: unknown;
  polymorphicPath?(record: unknown, options: Record<string, unknown>): string;
}

export type FieldOptions = {
  object?: unknown;
  skipDefaultIds?: boolean | null;
  allowMethodNamesOutsideObject?: boolean | null;
  index?: unknown;
  namespace?: unknown;
} & HtmlAttributes;

export type LabelOptions = FieldOptions;

export type TextFieldOptions = FieldOptions & {
  placeholder?: unknown;
};

export type SearchFieldOptions = TextFieldOptions & {
  autosave?: unknown;
  results?: unknown;
  onsearch?: unknown;
  incremental?: unknown;
};

export type FileFieldOptions = TextFieldOptions & {
  includeHidden?: boolean | null;
  directUpload?: boolean | null;
};

export type CheckboxOptions = FieldOptions & {
  includeHidden?: boolean | null;
  form?: unknown;
};

export type NumberFieldOptions = TextFieldOptions & {
  in?: Range | false | null;
  within?: Range | false | null;
  min?: unknown;
  max?: unknown;
};

export type DateFieldOptions = TextFieldOptions & {
  min?: unknown;
  max?: unknown;
};

export type DatetimeFieldOptions = DateFieldOptions & {
  includeSeconds?: boolean | null;
};

export type FormBuilderOptions = {
  builder?: typeof FormBuilder | false | null;
  namespace?: unknown;
  index?: unknown;
  skipDefaultIds?: boolean | null;
  allowMethodNamesOutsideObject?: boolean | null;
  childIndex?: unknown;
  includeId?: boolean | null;
  skipId?: boolean | null;
} & Record<string, unknown>;

type FormOptions = FormBuilderOptions & {
  url?: UrlForTarget;
  format?: string | null;
  skipEnforcingUtf8?: boolean | null;
  enforceUtf8?: boolean | null;
  multipart?: boolean | null;
  method?: HttpMethod | null;
  data?: unknown;
  authenticityToken?: string | boolean | null;
};

export type FormWithOptions = FormOptions & {
  html?: FormTagOptions;
  model?: unknown;
  scope?: string | null;
  local?: boolean | null;
  id?: unknown;
  class?: unknown;
};

export type FormForOptions = FormOptions & {
  html?: FormTagOptions | false | null;
  as?: string | false | null;
  remote?: boolean | null;
};

export type FieldsForOptions = FormBuilderOptions & {
  model?: unknown;
};

export let formWithGeneratesRemoteForms: boolean = true;

export let formWithGeneratesIds: boolean = false;

export let multipleFileFieldIncludeHidden: boolean = false;

export function setFormWithGeneratesRemoteForms(value: boolean): void {
  formWithGeneratesRemoteForms = value;
}

export function setFormWithGeneratesIds(value: boolean): void {
  formWithGeneratesIds = value;
}

export function setMultipleFileFieldIncludeHidden(value: boolean): void {
  multipleFileFieldIncludeHidden = value;
}

export async function formFor(
  this: FormHelperHost,
  record: unknown,
  options: FormForOptions = {},
  block?: (builder: FormBuilder) => unknown,
): Promise<SafeBuffer> {
  if (block === undefined) throw new ArgumentError("Missing block");

  let model: unknown;
  let objectName: unknown;
  if (typeof record === "string") {
    model = false;
    objectName = record;
  } else {
    model = record;
    const object = _objectForFormBuilder(record);
    if (object == null || object === false) {
      throw new ArgumentError("First argument in form cannot contain nil or be empty");
    }
    objectName =
      options["as"] != null && options["as"] !== false
        ? options["as"]
        : modelNameFromRecordOrClass(object).paramKey;
    applyFormForOptionsBang.call(this, object, options);
  }

  const remote = hashDelete(options, "remote");

  if (
    remote != null &&
    remote !== false &&
    (embedAuthenticityTokenInRemoteForms == null ||
      embedAuthenticityTokenInRemoteForms === false) &&
    isBlank(options["authenticityToken"])
  ) {
    options["authenticityToken"] = false;
  }

  options["model"] = model;
  options["scope"] = objectName;
  options["local"] = !(remote != null && remote !== false);
  options["skipDefaultIds"] = false;
  options["allowMethodNamesOutsideObject"] = Object.hasOwn(options, "allowMethodNamesOutsideObject")
    ? options.allowMethodNamesOutsideObject
    : false;

  return await formWith.call(this, options as FormWithOptions, block);
}

/** @internal */
export function applyFormForOptionsBang(
  this: FormHelperHost,
  object: unknown,
  options: Record<string, unknown>,
): void {
  object = convertToModel(object);

  const as = options["as"];
  const namespace = options["namespace"];
  const persisted =
    rbObjRespondTo(object, "isPersisted") && (object as { isPersisted(): unknown }).isPersisted();
  const action = persisted != null && persisted !== false ? "edit" : "new";
  if (options["html"] == null || options["html"] === false) options["html"] = {};
  reverseMergeBang(options["html"] as Record<string, unknown>, {
    class: as != null && as !== false ? `${action}_${as}` : domClass(object, action),
    id:
      presence(
        (as != null && as !== false ? [namespace, action, as] : [namespace, domId(object, action)])
          .filter((x) => x != null)
          .join("_"),
      ) ?? null,
  });
}

export async function formWith(
  this: FormHelperHost,
  kwargs: FormWithOptions = {},
  block?: (builder: FormBuilder) => unknown,
): Promise<SafeBuffer> {
  const { model: _model, scope: _scope, url: _url, format = null, ...rest } = kwargs;
  let scope = kwargs.scope ?? null;
  let url = kwargs.url ?? null;
  let model = "model" in kwargs ? kwargs.model : false;
  if (model == null) {
    throw new ArgumentError("Passed nil to the :model argument, expect an object or false");
  }

  const options: Record<string, unknown> = Object.assign(
    { allowMethodNamesOutsideObject: true, skipDefaultIds: !formWithGeneratesIds },
    rest,
  );

  if (model !== false) {
    if (url !== false) {
      url ??=
        format == null
          ? this.polymorphicPath!(model, {})
          : this.polymorphicPath!(model, { format: format });
    }

    model = convertToModel(_objectForFormBuilder(model));
    if (scope == null || (scope as unknown) === false) {
      scope = modelNameFromRecordOrClass(model).paramKey;
    }
  }

  if (block !== undefined) {
    const builder = instantiateBuilder.call(this, scope, model, options);
    const output = await capture.call(this, block as (...args: unknown[]) => unknown, builder);
    if (options["multipart"] == null || options["multipart"] === false) {
      options["multipart"] = builder.isMultipart();
    }

    const htmlOptions = htmlOptionsForFormWith.call(this, url, model, options);
    return await formTagWithBody.call(this, htmlOptions, output);
  } else {
    const htmlOptions = htmlOptionsForFormWith.call(this, url, model, options);
    return await formTagHtml.call(this, htmlOptions);
  }
}

export function fieldsFor(
  this: FormHelperHost,
  recordName: unknown,
  recordObject: unknown = null,
  options: FieldsForOptions = {},
  block?: (builder: FormBuilder) => unknown,
): Promise<SafeBuffer | null> {
  options = Object.assign(
    { model: recordObject, allowMethodNamesOutsideObject: false, skipDefaultIds: false },
    options,
  );

  return fields.call(this, recordName, options, block);
}

export function fields(
  this: FormHelperHost,
  scope: unknown = null,
  options: FieldsForOptions | ((builder: FormBuilder) => unknown) = {},
  block?: (builder: FormBuilder) => unknown,
): Promise<SafeBuffer | null> {
  if (isPlainObject(scope))
    [scope, options, block] = [null, scope, typeof options === "function" ? options : block];
  if (typeof options === "function") [options, block] = [{}, options];
  let model: unknown = options["model"] ?? null;
  options = Object.assign(
    { allowMethodNamesOutsideObject: true, skipDefaultIds: !formWithGeneratesIds },
    options,
  );
  delete options["model"];

  if (model != null && model !== false) {
    model = _objectForFormBuilder(model);
    if (scope == null || scope === false) scope = modelNameFromRecordOrClass(model).paramKey;
  }

  const builder = instantiateBuilder.call(this, scope, model, options);
  return capture.call(this, block as (...args: unknown[]) => unknown, builder);
}

export function label(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  contentOrOptions: unknown = null,
  options: LabelOptions | null = null,
  block?: (builder: LabelBuilder) => unknown,
): unknown {
  return new Label(objectName, method, this, contentOrOptions, options).render(block);
}

export function textField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: TextFieldOptions = {},
): unknown {
  return new TextField(objectName, method, this, options).render();
}

export function passwordField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: TextFieldOptions = {},
): unknown {
  return new PasswordField(objectName, method, this, options).render();
}

export function hiddenField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: TextFieldOptions = {},
): unknown {
  return new HiddenField(objectName, method, this, options).render();
}

export function fileField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: FileFieldOptions = {},
): unknown {
  options = Object.assign({ includeHidden: multipleFileFieldIncludeHidden }, options);

  return new FileField(
    objectName,
    method,
    this,
    convertDirectUploadOptionToUrl.call(this, { ...options }),
  ).render();
}

export function textarea(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: TextFieldOptions = {},
): unknown {
  return new TextArea(objectName, method, this, options).render();
}
export const textArea = textarea;

export function checkbox(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: CheckboxOptions = {},
  checkedValue: unknown = "1",
  uncheckedValue: unknown = "0",
): unknown {
  return new CheckBox(objectName, method, this, checkedValue, uncheckedValue, options).render();
}
export const checkBox = checkbox;

export function radioButton(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  tagValue: unknown,
  options: FieldOptions = {},
): unknown {
  return new RadioButton(objectName, method, this, tagValue, options).render();
}

export function colorField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: TextFieldOptions = {},
): unknown {
  return new ColorField(objectName, method, this, options).render();
}

export function searchField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: SearchFieldOptions = {},
): unknown {
  return new SearchField(objectName, method, this, options).render();
}

export function telephoneField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: TextFieldOptions = {},
): unknown {
  return new TelField(objectName, method, this, options).render();
}
export const phoneField = telephoneField;

export function dateField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: DateFieldOptions = {},
): unknown {
  return new DateField(objectName, method, this, options).render();
}

export function timeField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: DatetimeFieldOptions = {},
): unknown {
  return new TimeField(objectName, method, this, options).render();
}

export function datetimeField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: DatetimeFieldOptions = {},
): unknown {
  return new DatetimeLocalField(objectName, method, this, options).render();
}
export const datetimeLocalField = datetimeField;

export function monthField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: DateFieldOptions = {},
): unknown {
  return new MonthField(objectName, method, this, options).render();
}

export function weekField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: DateFieldOptions = {},
): unknown {
  return new WeekField(objectName, method, this, options).render();
}

export function urlField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: TextFieldOptions = {},
): unknown {
  return new UrlField(objectName, method, this, options).render();
}

export function emailField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: TextFieldOptions = {},
): unknown {
  return new EmailField(objectName, method, this, options).render();
}

export function numberField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: NumberFieldOptions = {},
): unknown {
  return new NumberField(objectName, method, this, options).render();
}

export function rangeField(
  this: FormHelperHost,
  objectName: unknown,
  method: unknown,
  options: NumberFieldOptions = {},
): unknown {
  return new RangeField(objectName, method, this, options).render();
}

export function _objectForFormBuilder(object: unknown): unknown {
  return Array.isArray(object) ? object.at(-1) : object;
}

/** @internal */
export function htmlOptionsForFormWith(
  this: FormHelperHost,
  urlForOptions: unknown = null,
  model: unknown = null,
  {
    html = {},
    local = !formWithGeneratesRemoteForms,
    skipEnforcingUtf8 = null,
    ...options
  }: Record<string, unknown> & {
    html?: Record<string, unknown>;
    local?: unknown;
    skipEnforcingUtf8?: unknown;
  } = {},
): Record<string, unknown> {
  const htmlOptions = Object.assign(
    slice(options, "id", "class", "multipart", "method", "data", "authenticityToken"),
    html,
  );
  const remote = hashDelete(html, "remote");
  htmlOptions["remote"] =
    remote != null && remote !== false ? remote : !(local != null && local !== false);
  if (rbObjRespondTo(model, "isPersisted") && (model as { isPersisted(): boolean }).isPersisted()) {
    if (htmlOptions["method"] == null || htmlOptions["method"] === false) {
      htmlOptions["method"] = "patch";
    }
  }
  if (skipEnforcingUtf8 == null) {
    if (Object.hasOwn(options, "enforceUtf8")) {
      htmlOptions["enforceUtf8"] = options["enforceUtf8"];
    }
  } else {
    htmlOptions["enforceUtf8"] = skipEnforcingUtf8 === false;
  }
  return htmlOptionsForForm.call(this, urlForOptions == null ? {} : urlForOptions, htmlOptions);
}

/** @internal */
export function instantiateBuilder(
  this: FormHelperHost,
  recordName: unknown,
  recordObject: unknown,
  options: Record<string, unknown>,
): FormBuilder {
  let object: unknown;
  let objectName: string | null = null;
  if (typeof recordName === "string") {
    object = recordObject;
    objectName = recordName;
  } else {
    object = recordName;
    if (object != null && object !== false) {
      objectName = modelNameFromRecordOrClass(object).paramKey;
    }
  }

  const builder = (
    options["builder"] != null && options["builder"] !== false
      ? options["builder"]
      : defaultFormBuilderClass.call(this)
  ) as typeof FormBuilder;
  return new builder(objectName, object, this, options);
}

/** @internal */
export function defaultFormBuilderClass(this: FormHelperHost): typeof FormBuilder {
  const builder =
    this.defaultFormBuilder != null && this.defaultFormBuilder !== false
      ? this.defaultFormBuilder
      : ActionView.Base.defaultFormBuilder;
  return (typeof builder === "string" ? constantize(builder) : builder) as typeof FormBuilder;
}

interface SubmitModel {
  isPersisted(): boolean;
  modelName: { human(): string; i18nKey: string };
}

export interface FormBuilder {
  /** @returnsUnknown PERMANENT */
  textField(method: unknown, options?: TextFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  passwordField(method: unknown, options?: TextFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  textarea(method: unknown, options?: TextFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  textArea(method: unknown, options?: TextFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  colorField(method: unknown, options?: TextFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  searchField(method: unknown, options?: SearchFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  telephoneField(method: unknown, options?: TextFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  phoneField(method: unknown, options?: TextFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  dateField(method: unknown, options?: DateFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  timeField(method: unknown, options?: DatetimeFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  datetimeField(method: unknown, options?: DatetimeFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  datetimeLocalField(method: unknown, options?: DatetimeFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  monthField(method: unknown, options?: DateFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  weekField(method: unknown, options?: DateFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  urlField(method: unknown, options?: TextFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  emailField(method: unknown, options?: TextFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  numberField(method: unknown, options?: NumberFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  rangeField(method: unknown, options?: NumberFieldOptions): unknown;
  /** @returnsUnknown PERMANENT */
  checkBox(
    method: unknown,
    options?: CheckboxOptions,
    checkedValue?: unknown,
    uncheckedValue?: unknown,
  ): unknown;
}

export class FormBuilder {
  declare static fieldHelpers: string[];

  static {
    classAttribute.call(this, "fieldHelpers", {
      default: [
        "fieldsFor",
        "fields",
        "label",
        "textField",
        "passwordField",
        "hiddenField",
        "fileField",
        "textarea",
        "checkbox",
        "radioButton",
        "colorField",
        "searchField",
        "telephoneField",
        "phoneField",
        "dateField",
        "timeField",
        "datetimeField",
        "datetimeLocalField",
        "monthField",
        "weekField",
        "urlField",
        "emailField",
        "numberField",
        "rangeField",
      ],
    });
  }

  declare private static __toPartialPath: string | undefined;
  objectName: string | null;
  object: unknown;
  options: FormBuilderOptions;
  private _multipart: unknown;
  readonly index: unknown;
  private _nestedChildIndex: Record<string, number>;
  private _template: FormHelperHost;
  private _defaultOptions: Record<string, unknown>;
  private _defaultHtmlOptions: Record<string, unknown>;
  private _autoIndex: unknown;
  private _emittedHiddenId: unknown;

  get multipart(): unknown {
    return this._multipart;
  }

  set multipart(multipart: unknown) {
    this._multipart = multipart;

    const parentBuilder = this.options["parentBuilder"] as FormBuilder | null | undefined;
    if (parentBuilder != null) {
      parentBuilder.multipart = multipart;
    }
  }

  isMultipart(): unknown {
    return this.multipart;
  }

  /** @internal */
  static _toPartialPath(): string {
    if (!Object.hasOwn(this, "__toPartialPath")) {
      this.__toPartialPath = underscore(demodulize(this.name)).replace(/_builder$/, "");
    }
    return this.__toPartialPath!;
  }

  toPartialPath(): string {
    return (this.constructor as typeof FormBuilder)._toPartialPath();
  }

  toModel(): this {
    return this;
  }

  constructor(
    objectName: string | null,
    object: unknown,
    template: unknown,
    options: FormBuilderOptions,
  ) {
    this._nestedChildIndex = {};
    this.objectName = objectName;
    this.object = object;
    this._template = template as FormHelperHost;
    this.options = options;
    this._defaultOptions = this.options
      ? slice(this.options, "index", "namespace", "skipDefaultIds", "allowMethodNamesOutsideObject")
      : {};
    const { skipDefaultIds, allowMethodNamesOutsideObject, ...defaultHtmlOptions } =
      this._defaultOptions;
    this._defaultHtmlOptions = defaultHtmlOptions;

    this.convertToLegacyOptions(this.options);

    if (this.objectName?.endsWith("[]")) {
      if (object == null || object === false) {
        object = (this._template as unknown as Record<string, unknown>)[
          this.objectName.slice(0, -2)
        ];
      }
      if (object != null && object !== false && rbObjRespondTo(object, "toParam")) {
        this._autoIndex = toParam(object);
      } else {
        throw new ArgumentError(
          `object[] naming but object param and @object var don't exist or don't respond to to_param: ${rbInspect(object)}`,
        );
      }
    }

    this._multipart = null;
    const index = options["index"];
    this.index = index != null && index !== false ? index : options["childIndex"];
  }

  id(): unknown {
    const html = this.options["html"] as Record<string, unknown> | null | undefined;
    const id = html?.["id"];
    return id != null && id !== false ? id : this.options["id"];
  }

  fieldId(method: unknown, ...suffixes: unknown[]): string {
    const kwargs = extractOptionsBang(suffixes);
    const namespace = fetch(
      kwargs,
      "namespace",
      rbBlock(() => this.options["namespace"]),
    );
    const index = fetch(
      kwargs,
      "index",
      rbBlock(() => this.options["index"]),
    );
    return this._template.fieldId(this.objectName, method, ...suffixes, {
      namespace: namespace,
      index: index,
    });
  }

  fieldName(method: unknown, ...methods: unknown[]): string {
    const kwargs = extractOptionsBang(methods);
    const multiple = Object.hasOwn(kwargs, "multiple") ? kwargs.multiple : false;
    const index = fetch(
      kwargs,
      "index",
      rbBlock(() => this.options["index"]),
    );
    const objectName = fetch(
      this.options,
      "as",
      rbBlock(() => this.objectName),
    );

    return this._template.fieldName(objectName, method, ...methods, {
      index: index,
      multiple: multiple,
    });
  }

  static {
    CodeGenerator.batch(this, __FILE__, __LINE__, (codeGenerator) => {
      const excluded = [
        "label",
        "checkbox",
        "radioButton",
        "fieldsFor",
        "fields",
        "hiddenField",
        "fileField",
      ];
      for (const selector of this.fieldHelpers.filter((helper) => !excluded.includes(helper))) {
        codeGenerator.classEval((batch) => {
          batch.push((proto) => {
            proto[selector] = function (
              this: FormBuilder,
              method: unknown,
              options: Record<string, unknown> = {},
            ): unknown {
              return (this._template as unknown as Record<string, (...args: unknown[]) => unknown>)[
                selector
              ].call(this._template, this.objectName, method, this.objectifyOptions(options));
            };
          });
        });
      }
    });
    this.prototype.textArea = this.prototype.textarea;
    rbClearMethodCache();
  }

  fieldsFor(
    recordName: unknown,
    recordObject: unknown = null,
    fieldsOptions: FieldsForOptions | null = null,
    block?: (builder: FormBuilder) => unknown,
  ): unknown {
    if (
      fieldsOptions == null &&
      (isPlainObject(recordObject) || recordObject instanceof Hash) &&
      isExtractableOptions(recordObject)
    ) {
      [fieldsOptions, recordObject] = [recordObject as Record<string, unknown>, null];
    }
    fieldsOptions ||= {};
    if (fieldsOptions["builder"] == null || fieldsOptions["builder"] === false) {
      fieldsOptions["builder"] = this.options["builder"];
    }
    fieldsOptions["namespace"] = this.options["namespace"];
    fieldsOptions["parentBuilder"] = this;

    if (typeof recordName === "string") {
      if (this.isNestedAttributesAssociation(recordName)) {
        return this.fieldsForWithNestedAttributes(recordName, recordObject, fieldsOptions, block);
      }
    } else {
      recordObject = this._template._objectForFormBuilder(recordName);
      recordName = modelNameFromRecordOrClass(recordObject).paramKey;
    }

    let objectName = this.objectName;
    let index: unknown = null;
    if (Object.hasOwn(this.options, "index")) {
      index = this.options["index"];
    } else if (this._autoIndex !== undefined) {
      objectName = rbObjAsString(objectName);
      if (objectName.endsWith("[]")) objectName = objectName.slice(0, -2);
      index = this._autoIndex;
    }

    if (index != null && index !== false) {
      recordName = `${objectName}[${index}][${recordName}]`;
    } else if ((recordName as string).endsWith("[]")) {
      recordName = `${objectName}[${(recordName as string).slice(0, -2)}][${(recordObject as { id: unknown }).id}]`;
    } else {
      recordName = `${objectName}[${recordName}]`;
    }
    fieldsOptions["childIndex"] = index;

    return this._template.fieldsFor(recordName, recordObject, fieldsOptions, block);
  }

  fields(
    scope: unknown = null,
    options: FieldsForOptions | ((builder: FormBuilder) => unknown) = {},
    block?: (builder: FormBuilder) => unknown,
  ): unknown {
    if (isPlainObject(scope))
      [scope, options, block] = [null, scope, typeof options === "function" ? options : block];
    if (typeof options === "function") [options, block] = [{}, options];
    const { model = null, ...rest }: { model?: unknown; [key: string]: unknown } = options;
    options = rest;
    options["allowMethodNamesOutsideObject"] = true;
    options["skipDefaultIds"] = !formWithGeneratesIds;

    this.convertToLegacyOptions(options);

    return this.fieldsFor(scope != null && scope !== false ? scope : model, model, options, block);
  }

  label(
    method: unknown,
    text: unknown = null,
    options: LabelOptions = {},
    block?: (builder: LabelBuilder) => unknown,
  ): unknown {
    return this._template.label(
      this.objectName,
      method,
      text,
      this.objectifyOptions(options),
      block,
    );
  }

  checkbox(
    method: unknown,
    options: CheckboxOptions = {},
    checkedValue: unknown = "1",
    uncheckedValue: unknown = "0",
  ): unknown {
    return this._template.checkbox(
      this.objectName,
      method,
      this.objectifyOptions(options),
      checkedValue,
      uncheckedValue,
    );
  }

  static {
    this.prototype.checkBox = this.prototype.checkbox;
    rbClearMethodCache();
  }

  radioButton(method: unknown, tagValue: unknown, options: FieldOptions = {}): unknown {
    return this._template.radioButton(
      this.objectName,
      method,
      tagValue,
      this.objectifyOptions(options),
    );
  }

  hiddenField(method: unknown, options: TextFieldOptions = {}): unknown {
    if (method === "id") this._emittedHiddenId = true;
    return this._template.hiddenField(this.objectName, method, this.objectifyOptions(options));
  }

  fileField(method: unknown, options: FileFieldOptions = {}): unknown {
    this.multipart = true;
    return this._template.fileField(this.objectName, method, this.objectifyOptions(options));
  }

  isEmittedHiddenId(): unknown {
    return (this._emittedHiddenId ??= null);
  }

  submit(value: unknown = null, options: HtmlAttributes | Hash<string, unknown> = {}): SafeBuffer {
    if (isPlainObject(value) || value instanceof Hash) {
      [value, options] = [null, value as Record<string, unknown> | Hash<string, unknown>];
    }
    if (value == null || value === false) value = this.submitDefaultValue();
    return this._template.submitTag(value, options);
  }

  async button(
    value: unknown = null,
    options: HtmlAttributes | ((value: unknown) => unknown) = {},
    block?: (value: unknown) => unknown,
  ): Promise<SafeBuffer> {
    if (typeof value === "function") {
      [value, block] = [null, value as (value: unknown) => unknown];
    }
    if (typeof options === "function") [options, block] = [{}, options];
    if (isPlainObject(value) || value instanceof Hash) {
      [value, options] = [null, value as Record<string, unknown>];
    } else if (typeof value === "string" && value.startsWith(":")) {
      value = value.slice(1);
      [value, options] = [
        null,
        Object.assign({ name: this.fieldName(value), id: this.fieldId(value) }, options),
      ];
    }
    if (value == null || value === false) value = this.submitDefaultValue();

    if (block !== undefined) {
      value = await this._template.capture(() => block(value));
    }

    const formmethod = options["formmethod"];
    if (
      isPresent(formmethod) &&
      !/post|get/i.test(rbObjAsString(formmethod)) &&
      !Object.hasOwn(options, "name") &&
      !Object.hasOwn(options, "value")
    ) {
      Object.assign(options, { formmethod: "post", name: "_method", value: formmethod });
    }

    return this._template.buttonTag(value, options);
  }

  private objectifyOptions(options: Record<string, unknown>): Record<string, unknown> {
    const result = { ...this._defaultOptions, ...options };
    result["object"] = this.object;
    return result;
  }

  private submitDefaultValue(): string {
    const object = convertToModel(this.object) as SubmitModel | null | false;
    const key =
      object != null && object !== false ? (object.isPersisted() ? "update" : "create") : "submit";

    const model = rbObjRespondTo(object, "modelName")
      ? (object as SubmitModel).modelName.human()
      : humanize(this.objectName ?? "");

    const defaults: string[] = [];
    if (rbObjRespondTo(object, "modelName") && (this.objectName ?? "") === model.toLowerCase()) {
      defaults.push(`:helpers.submit.${(object as SubmitModel).modelName.i18nKey}.${key}`);
    } else {
      defaults.push(`:helpers.submit.${this.objectName ?? ""}.${key}`);
    }
    defaults.push(`:helpers.submit.${key}`);
    defaults.push(`${humanize(key)} ${model}`);

    return I18n.t(defaults.shift(), { model: model, default: defaults }) as string;
  }

  private isNestedAttributesAssociation(associationName: string): boolean {
    return rbObjRespondTo(this.object, `${associationName}_attributes=`);
  }

  private async fieldsForWithNestedAttributes(
    associationName: string,
    association: unknown,
    options: Record<string, unknown>,
    block?: (builder: FormBuilder) => unknown,
  ): Promise<unknown> {
    const name = `${this.objectName}[${associationName}_attributes]`;
    association = convertToModel(association);

    if (rbObjRespondTo(association, "isPersisted")) {
      if (rbObjRespondTo(rbFSend(this.object, associationName), "toAry")) {
        association = [association];
      }
    } else if (!rbObjRespondTo(association, "toAry")) {
      association = rbFSend(this.object, associationName);
    }

    if (rbObjRespondTo(association, "toAry")) {
      const explicitChildIndex = options["childIndex"];
      const output = new SafeBuffer();
      for (const child of association as Iterable<unknown>) {
        if (explicitChildIndex != null && explicitChildIndex !== false) {
          if (rbObjRespondTo(explicitChildIndex, "call")) {
            options["childIndex"] = (explicitChildIndex as () => unknown)();
          }
        } else {
          options["childIndex"] = this.nestedChildIndex(name);
        }
        const content = await this.fieldsForNestedModel(
          `${name}[${options["childIndex"]}]`,
          child,
          options,
          block,
        );
        if (content != null) output.concat(content);
      }
      return output;
    } else if (association != null && association !== false) {
      return await this.fieldsForNestedModel(name, association, options, block);
    }
    return null;
  }

  private async fieldsForNestedModel(
    name: string,
    object: unknown,
    fieldsOptions: Record<string, unknown>,
    block?: (builder: FormBuilder) => unknown,
  ): Promise<SafeBuffer | null> {
    object = convertToModel(object);
    const persisted = (object as { isPersisted(): unknown }).isPersisted();
    const emitHiddenId =
      persisted != null && persisted !== false
        ? fetch(
            fieldsOptions,
            "includeId",
            rbBlock(() =>
              Object.hasOwn(this.options, "includeId") ? this.options.includeId : true,
            ),
          )
        : persisted;

    return await this._template.fieldsFor(name, object, fieldsOptions, async (f) => {
      const output = await this._template.capture(block as (...args: unknown[]) => unknown, f);
      if (output != null && emitHiddenId != null && emitHiddenId !== false) {
        const emittedHiddenId = f.isEmittedHiddenId();
        if (emittedHiddenId == null || emittedHiddenId === false) {
          output.concat(f.hiddenField("id"));
        }
      }
      return output;
    });
  }

  private nestedChildIndex(name: string): number {
    this._nestedChildIndex[name] ??= -1;
    return (this._nestedChildIndex[name] += 1);
  }

  private convertToLegacyOptions(options: Record<string, unknown>): void {
    if (Object.hasOwn(options, "skipId")) {
      options["includeId"] = !hashDelete(options, "skipId");
    }
  }
}

onLoad("action_view", (base: object) => {
  cattrAccessor.call(base, "defaultFormBuilder", {
    instanceWriter: false,
    instanceReader: false,
    default: FormBuilder,
  });
});

export class FormHelper {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
}

extend(FormHelper, Concern);
Object.defineProperty(FormHelper, reopenable, {
  /** @noRailsEquivalent PERMANENT */
  value: true,
});

include(FormHelper, FormTagHelper);
include(FormHelper, UrlHelper);
include(FormHelper, ModelNaming);
include(FormHelper, RecordIdentifier);

attrInternal.call(FormHelper.prototype, "defaultFormBuilder");
Object.assign(FormHelper.prototype, { formFor, applyFormForOptionsBang, formWith, fieldsFor });
Object.assign(FormHelper.prototype, { fields, label, textField, passwordField, hiddenField });
Object.assign(FormHelper.prototype, { fileField, textarea, textArea, checkbox, checkBox });
Object.assign(FormHelper.prototype, { radioButton, colorField, searchField, telephoneField });
Object.assign(FormHelper.prototype, { phoneField, dateField, timeField, datetimeField });
Object.assign(FormHelper.prototype, { datetimeLocalField, monthField, weekField, urlField });
Object.assign(FormHelper.prototype, { emailField, numberField, rangeField, _objectForFormBuilder });
Object.assign(FormHelper.prototype, {
  htmlOptionsForFormWith,
  instantiateBuilder,
  defaultFormBuilderClass,
});
