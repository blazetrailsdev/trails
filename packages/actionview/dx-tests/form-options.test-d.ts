import { FormBuilder } from "@blazetrails/actionview";
import type {
  CheckboxOptions,
  DateFieldOptions,
  DatetimeFieldOptions,
  FieldOptions,
  FileFieldOptions,
  FormForOptions,
  FormTagOptions,
  FormWithOptions,
  HtmlAttributes,
  LabelOptions,
  NumberFieldOptions,
  SearchFieldOptions,
  SelectHtmlOptions,
  SelectOptions,
  SelectTagOptions,
  TextFieldOptions,
  fields,
  fieldsFor,
  formFor,
  formTag,
  formWith,
  imageSubmitTag,
  numberFieldTag,
  selectTag,
  textField,
  textFieldTag,
  textareaTag,
} from "@blazetrails/actionview";
import type { collectionSelect, select } from "@blazetrails/actionview/helpers/form-options-helper";
import { TimeZone, htmlSafe } from "@blazetrails/activesupport";
import { Range } from "@blazetrails/ruby-compat/range";
import { describe, expectTypeOf, it } from "vitest";

declare const f: FormBuilder;
declare const view: {
  collectionSelect: OmitThisParameter<typeof collectionSelect>;
  fields: OmitThisParameter<typeof fields>;
  fieldsFor: OmitThisParameter<typeof fieldsFor>;
  formFor: OmitThisParameter<typeof formFor>;
  formTag: OmitThisParameter<typeof formTag>;
  formWith: OmitThisParameter<typeof formWith>;
  imageSubmitTag: OmitThisParameter<typeof imageSubmitTag>;
  numberFieldTag: OmitThisParameter<typeof numberFieldTag>;
  select: OmitThisParameter<typeof select>;
  selectTag: OmitThisParameter<typeof selectTag>;
  textField: OmitThisParameter<typeof textField>;
  textFieldTag: OmitThisParameter<typeof textFieldTag>;
  textareaTag: OmitThisParameter<typeof textareaTag>;
};
declare const untyped: Record<string, unknown>;

describe("the options of a form field helper", () => {
  it("takes the keys Rails reads and any HTML attribute", () => {
    view.textField("post", "title", {
      index: 1,
      skipDefaultIds: true,
      placeholder: true,
      "data-role": "title",
      "hx-get": "/search",
    });
    f.textField("title", { namespace: "a", "data-role": "title", "hx-get": "/search" });
    f.label("title", "Title", { index: 1, for: "title", "hx-get": "/search" });
    f.fileField("cover", { accept: ["image/png"], directUpload: true, "hx-get": "/search" });
    f.checkbox("secret", { includeHidden: false, form: "other", "hx-get": "/search" });
    f.numberField("price", { in: new Range(1, 10), step: 2, "hx-get": "/search" });
    f.searchField("query", { autosave: true, results: 5, "hx-get": "/search" });
    f.dateField("writtenOn", { min: "2027-01-01", "hx-get": "/search" });
    f.timeField("startsAt", { includeSeconds: false, min: "10:00", "hx-get": "/search" });
  });

  it("rejects a wrong value for a key Rails reads", () => {
    // @ts-expect-error skipDefaultIds is a flag
    view.textField("post", "title", { skipDefaultIds: "no" });
    // @ts-expect-error skipDefaultIds is a flag
    f.textField("title", { skipDefaultIds: "no" });
    // @ts-expect-error skipDefaultIds is a flag
    f.label("title", "Title", { skipDefaultIds: "no" });
    // @ts-expect-error skipDefaultIds is a flag
    f.radioButton("category", "trails", { skipDefaultIds: "no" });
    // @ts-expect-error includeHidden is a flag
    f.checkbox("secret", { includeHidden: "no" });
    // @ts-expect-error directUpload is a flag
    f.fileField("cover", { directUpload: "no" });
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'min' for an instance of Integer
    f.numberField("price", { in: 5 });
    // @ts-expect-error includeSeconds is a flag
    f.datetimeField("startsAt", { includeSeconds: "no" });
  });

  it("accepts a variable whose keys are not known", () => {
    view.textField("post", "title", untyped);
    f.textField("title", untyped);
    f.label("title", "Title", untyped);
    f.checkbox("secret", untyped);
    f.radioButton("category", "trails", untyped);
    f.fileField("cover", untyped);
    f.numberField("price", untyped);
    f.searchField("query", untyped);
    f.dateField("writtenOn", untyped);
    f.datetimeField("startsAt", untyped);
  });

  it("can be passed on to a method that takes any hash", () => {
    expectTypeOf<
      | HtmlAttributes
      | FieldOptions
      | LabelOptions
      | TextFieldOptions
      | CheckboxOptions
      | FileFieldOptions
      | NumberFieldOptions
      | SearchFieldOptions
      | DateFieldOptions
      | DatetimeFieldOptions
    >().toExtend<Record<string, unknown>>();
  });
});

describe("the options of a select helper", () => {
  it("takes the keys Rails reads, and any HTML attribute after them", () => {
    view.select("post", "author", ["Ann"], { includeBlank: "None", prompt: true }, { index: 1 });
    view.select("post", "author", ["Ann"], { selected: "Ann" }, { "hx-get": "/search" });
    view.select("post", "author", ["Ann"], { prompt: { value: "", text: "Pick" } });
    view.collectionSelect("post", "author", [], "id", "name", { includeBlank: true });
    f.select("author", ["Ann"], { includeBlank: "None" }, { class: "wide", "hx-get": "/search" });
    f.collectionSelect("author", [], "id", "name", { disabled: ["Ann"] }, { multiple: true });
    f.timeZoneSelect("zone", null, { default: "UTC" }, { "hx-get": "/search" });
    f.timeZoneSelect("zone", null, { model: { all: () => [{ name: "UTC" }] } });
    f.timeZoneSelect("zone", /US/, { model: TimeZone });
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'name' for an Integer
    f.timeZoneSelect("zone", null, { model: { all: () => [1] } });
  });

  it("rejects a wrong value, and an attribute that belongs in htmlOptions", () => {
    // @ts-expect-error includeBlank is a flag or a text
    view.select("post", "author", ["Ann"], { includeBlank: 5 });
    // @ts-expect-error includeBlank is a flag or a text
    f.select("author", ["Ann"], { includeBlank: 5 });
    // @ts-expect-error class belongs in htmlOptions, and is dropped here
    view.select("post", "author", ["Ann"], { class: "wide" });
    // @ts-expect-error class belongs in htmlOptions, and is dropped here
    f.select("author", ["Ann"], { class: "wide" });
  });

  it("accepts a variable whose keys are not known", () => {
    view.select("post", "author", ["Ann"], untyped, untyped);
    f.select("author", ["Ann"], untyped, untyped);
    expectTypeOf<SelectOptions | SelectHtmlOptions>().toExtend<Record<string, unknown>>();
  });
});

describe("the options of a form", () => {
  class TailwindFormBuilder extends FormBuilder {}

  it("takes the keys Rails reads, and a custom builder's own", () => {
    view.formWith({ model: {}, data: { turbo: false } }, () => "");
    view.formWith({ model: {}, builder: TailwindFormBuilder, theme: "dark" }, () => "");
    view.formWith({ url: "/posts", method: "patch", html: { "hx-get": "/search" } }, () => "");
    view.formFor({}, { as: "post", remote: true, html: { multipart: true } }, () => "");
    view.formFor({}, { html: null }, () => "");
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of nil into Hash
    view.formWith({ html: null }, () => "");
    view.fields("post", { model: {}, skipDefaultIds: true }, () => "");
    view.fieldsFor("post", {}, { index: 1, includeId: false }, () => "");
    f.fieldsFor("author", {}, { childIndex: 1 }, () => "");
  });

  it("rejects a wrong value for a key Rails reads", () => {
    // @ts-expect-error multipart is a flag
    view.formWith({ multipart: "yes" }, () => "");
    // @ts-expect-error multipart is a flag
    view.formFor({}, { multipart: "yes" }, () => "");
    // @ts-expect-error a builder is a FormBuilder
    view.formWith({ builder: Date }, () => "");
    // @ts-expect-error skipDefaultIds is a flag
    view.fields("post", { skipDefaultIds: "no" }, () => "");
  });

  it("accepts a variable whose keys are not known", () => {
    view.formWith(untyped, () => "");
    view.formFor({}, untyped, () => "");
    view.fields("post", untyped, () => "");
    view.fieldsFor("post", {}, untyped, () => "");
    expectTypeOf<FormWithOptions | FormForOptions>().toExtend<Record<string, unknown>>();
  });
});

describe("the options of a form tag helper", () => {
  it("takes the keys Rails reads and any HTML attribute", () => {
    view.formTag("/posts", { multipart: true, method: "patch", "hx-get": "/search" });
    view.formTag("/posts", { authenticityToken: false });
    view.formTag("/posts", { authenticityToken: null });
    view.formTag("/posts", { authenticityToken: "token" });
    view.selectTag("author", "<option>", { includeBlank: "All", "hx-get": "/search" });
    view.selectTag("author", "<option>", { includeBlank: htmlSafe("&mdash;") });
    view.textFieldTag("q", null, { placeholder: "Search", "hx-get": "/search" });
    view.textareaTag("body", null, { size: "10x20", escape: false, "hx-get": "/search" });
    view.numberFieldTag("n", null, { in: new Range(1, 10), "hx-get": "/search" });
    view.imageSubmitTag("go.png", { skipPipeline: true, "hx-get": "/search" });
  });

  it("rejects a wrong value for a key Rails reads", () => {
    // @ts-expect-error multipart is a flag
    view.formTag("/posts", { multipart: "yes" });
    // @ts-expect-error authenticityToken is a token or a flag
    view.formTag("/posts", { authenticityToken: 5 });
    // @ts-expect-error includeBlank is a flag or a text
    view.selectTag("author", "<option>", { includeBlank: 5 });
    // @ts-expect-error skipPipeline is a flag
    view.imageSubmitTag("go.png", { skipPipeline: "no" });
  });

  it("accepts a variable whose keys are not known", () => {
    view.formTag("/posts", untyped);
    view.selectTag("author", "<option>", untyped);
    view.textFieldTag("q", null, untyped);
    expectTypeOf<FormTagOptions | SelectTagOptions>().toExtend<Record<string, unknown>>();
  });
});

describe("a FormBuilder subclass", () => {
  it("overrides a generated field helper", () => {
    class LabelledFormBuilder extends FormBuilder {
      override textField(method: unknown, options: TextFieldOptions = {}): unknown {
        return [this.label(method), super.textField(method, options)];
      }
      override hiddenField(method: unknown, options: TextFieldOptions = {}): unknown {
        return super.hiddenField(method, options);
      }
      override checkBox(method: unknown, options: CheckboxOptions = {}): unknown {
        return super.checkBox(method, options);
      }
    }
    expectTypeOf(LabelledFormBuilder).toExtend<typeof FormBuilder>();
  });

  it("may return anything from an override, as field_error_proc may", () => {
    class WrappingFormBuilder extends FormBuilder {
      override textField(method: unknown, options: TextFieldOptions = {}): unknown {
        return this.hiddenField(method, options);
      }
      override emailField(): string {
        return "<input>";
      }
      override async urlField(method: unknown, options: TextFieldOptions = {}): Promise<unknown> {
        return super.urlField(method, options);
      }
    }
    expectTypeOf(WrappingFormBuilder).toExtend<typeof FormBuilder>();
  });
});
