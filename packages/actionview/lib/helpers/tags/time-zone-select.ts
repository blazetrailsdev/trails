import { Tags } from "../../namespaces.js";
import { TimeZone, type SafeBuffer } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";

import { FormOptionsHelper } from "../form-options-helper.js";
import { Base } from "./base.js";
import { SelectRenderer } from "./select-renderer.js";

export class TimeZoneSelect extends Base {
  private _priorityZones: unknown;
  private _htmlOptions: Record<string, unknown>;

  constructor(
    objectName: unknown,
    methodName: unknown,
    templateObject: unknown,
    priorityZones: unknown,
    options: Record<string, unknown>,
    htmlOptions: Record<string, unknown>,
  ) {
    super(objectName, methodName, templateObject, options);
    this._priorityZones = priorityZones;
    this._htmlOptions = htmlOptions;
  }

  override render(): unknown {
    const value = this.value();
    return this.selectContentTag(
      this.timeZoneOptionsForSelect(
        rtest(value) ? value : this._options["default"],
        this._priorityZones,
        rtest(this._options["model"]) ? this._options["model"] : TimeZone,
      ),
      this._options,
      this._htmlOptions,
    );
  }
}

export interface TimeZoneSelect {
  /** @internal */
  selectContentTag(
    optionTags: unknown,
    options: Record<string, unknown>,
    htmlOptions: Record<string, unknown>,
  ): unknown;
  timeZoneOptionsForSelect(
    selected?: unknown,
    priorityZones?: unknown,
    model?: unknown,
  ): SafeBuffer | string;
}

include(TimeZoneSelect, SelectRenderer);
include(TimeZoneSelect, FormOptionsHelper);

Tags.TimeZoneSelect = TimeZoneSelect;
