import { Tags } from "../../namespaces.js";
import { humanize, stringifyKeys } from "@blazetrails/activesupport";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { rbModName } from "@blazetrails/ruby-compat/object";

import { Base } from "./base.js";
import { Placeholderable } from "./placeholderable.js";
import { Translator } from "./translator.js";

export class TextField extends Base {
  declare protected static _fieldType?: string;

  /**
   * @inlinedFrom ActionView::Helpers::Tags::Placeholderable#initialize rails/v8.0.5.2/actionview/lib/action_view/helpers/tags/placeholderable.rb:7-20
   * @missingRailsName objectName — PERMANENT
   * @missingRailsName methodName — PERMANENT
   */
  constructor(
    objectName: unknown,
    methodName: unknown,
    templateObject: unknown,
    options: Record<string, unknown> = {},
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
  }

  /** @missingRailsName options — PERMANENT */
  override render(): unknown {
    const options = stringifyKeys(this._options);
    if (!Object.hasOwn(options, "size")) options["size"] = options["maxlength"];
    if (options["type"] == null || options["type"] === false) options["type"] = this.fieldType();
    if (this.fieldType() !== "file") {
      options["value"] = fetch(
        options,
        "value",
        block(() => this.valueBeforeTypeCast()),
      );
    }
    this.addDefaultNameAndField(options);
    return this.tag("input", options);
  }

  static fieldType(): string {
    if (!Object.hasOwn(this, "_fieldType")) {
      this._fieldType = rbModName(this)!.split("::").at(-1)!.replace("Field", "").toLowerCase();
    }
    return this._fieldType!;
  }

  private fieldType(): string {
    return (this.constructor as typeof TextField).fieldType();
  }
}

include(TextField, Placeholderable);

Tags.TextField = TextField;
