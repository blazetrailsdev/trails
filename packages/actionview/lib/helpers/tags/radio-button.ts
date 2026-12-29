import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Tags } from "../../namespaces.js";
import { stringifyKeys } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat/include";

import { Base } from "./base.js";
import { Checkable } from "./checkable.js";

export class RadioButton extends Base {
  declare isInputChecked: (options: Record<string, unknown>) => boolean;
  private _tagValue: unknown;

  constructor(
    objectName: unknown,
    methodName: unknown,
    templateObject: unknown,
    tagValue: unknown,
    options: Record<string, unknown>,
  ) {
    super(objectName, methodName, templateObject, options);
    this._tagValue = tagValue;
  }

  override render(): unknown {
    const options = stringifyKeys(this._options);
    options["type"] = "radio";
    options["value"] = this._tagValue;
    if (this.isInputChecked(options)) options["checked"] = "checked";
    this.addDefaultNameAndFieldForValue(this._tagValue, options);
    return this.tag("input", options);
  }

  private isChecked(value: unknown): boolean {
    return rbObjAsString(value) === rbObjAsString(this._tagValue);
  }
}

include(RadioButton, Checkable);

Tags.RadioButton = RadioButton;
