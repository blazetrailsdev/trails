import { except, fetch, hashDelete, block as rbBlock, classModule } from "@blazetrails/ruby-compat";

type Options = Record<string, unknown>;

interface ActionTextTagHost {
  _options: Options;
  _block?: () => unknown;
  object: unknown;
  _templateObject: {
    domId(record: unknown, prefix: string): string;
    lexxyRichTextareaTag(
      name: unknown,
      value: unknown,
      options: Options,
      block?: () => unknown,
    ): Promise<unknown>;
  };
  addDefaultNameAndId(options: Options): void;
  value(): unknown;
  errorWrapping(tag: unknown): unknown;
}

export class ActionTextTag {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  async lexxyRender(this: ActionTextTagHost): Promise<unknown> {
    const options = { ...this._options };

    this.addDefaultNameAndId(options);
    if (this.object != null) {
      if (options["input"] == null || options["input"] === false) {
        options["input"] = this._templateObject.domId(
          this.object,
          [options["id"], "trix_input"].filter((x) => x != null).join("_"),
        );
      }
    }
    const htmlTag = await this._templateObject.lexxyRichTextareaTag(
      hashDelete(options, "name"),
      fetch(
        options,
        "value",
        rbBlock(() => this.value()),
      ),
      except(options, "value"),
      this._block,
    );
    return this.errorWrapping(htmlTag);
  }
}

declare module "@blazetrails/actiontext/app/helpers/action-text/tag-helper.js" {
  interface ActionText {
    lexxyRender(): Promise<unknown>;
  }
}
