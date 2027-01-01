import { FormBuilder } from "@blazetrails/actionview";
import type {
  CheckboxOptions,
  DateFieldOptions,
  DatetimeFieldOptions,
  FieldOptions,
  FileFieldOptions,
  HtmlAttributes,
  LabelOptions,
  NumberFieldOptions,
  SearchFieldOptions,
  TextFieldOptions,
  textField,
} from "@blazetrails/actionview";
import { Range } from "@blazetrails/ruby-compat/range";
import { describe, expectTypeOf, it } from "vitest";

declare const f: FormBuilder;
declare const view: { textField: OmitThisParameter<typeof textField> };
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
