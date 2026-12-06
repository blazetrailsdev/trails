import { Tags } from "../../namespaces.js";
import { stringifyKeys } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat/include";

import { Base } from "./base.js";
import { Checkable } from "./checkable.js";

export class RadioButton extends Base {
  declare protected isInputChecked: (options: Record<string, unknown>) => boolean;
  private tagValue: unknown;

  constructor(
    objectName: unknown,
    methodName: unknown,
    templateObject: unknown,
    tagValue: unknown,
    options: Record<string, unknown>,
  ) {
    super(objectName, methodName, templateObject, options);
    this.tagValue = tagValue;
  }

  override render(): unknown {
    const options = stringifyKeys(this.options);
    options["type"] = "radio";
    options["value"] = this.tagValue;
    if (this.isInputChecked(options)) options["checked"] = "checked";
    this.addDefaultNameAndFieldForValue(this.tagValue, options);
    return this.tag("input", options);
  }

  private isChecked(value: unknown): boolean {
    return String(value ?? "") === String(this.tagValue ?? "");
  }
}

include(RadioButton, Checkable);

Tags.RadioButton = RadioButton;
