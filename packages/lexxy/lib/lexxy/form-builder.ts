import { classModule } from "@blazetrails/ruby-compat";

type Options = Record<string, unknown>;

interface FormBuilderHost {
  _template: {
    lexxyRichTextarea(
      objectName: unknown,
      method: unknown,
      options: Options,
      block?: () => unknown,
    ): Promise<unknown>;
  };
  objectName: unknown;
  objectifyOptions(options: Options): Options;
}

export class FormBuilder {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  lexxyRichTextarea(
    this: FormBuilderHost,
    method: unknown,
    options: Options = {},
    block?: () => unknown,
  ): Promise<unknown> {
    return this._template.lexxyRichTextarea(
      this.objectName,
      method,
      this.objectifyOptions(options),
      block,
    );
  }

  declare lexxyRichTextArea: FormBuilder["lexxyRichTextarea"];
}

FormBuilder.prototype.lexxyRichTextArea = FormBuilder.prototype.lexxyRichTextarea;
