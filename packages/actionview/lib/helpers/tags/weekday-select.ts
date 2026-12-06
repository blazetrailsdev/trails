import { Tags } from "../../namespaces.js";
import type { SafeBuffer } from "@blazetrails/activesupport";
import { Date as RubyDate } from "@blazetrails/date";
import { include } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";

import { FormOptionsHelper } from "../form-options-helper.js";
import { Base } from "./base.js";
import { SelectRenderer } from "./select-renderer.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include SelectRenderer, FormOptionsHelper` (tags/weekday_select.rb:6-7); the class/interface merge is how the mixins surface on the type side.
export class WeekdaySelect extends Base {
  private _htmlOptions: Record<string, unknown>;

  constructor(
    objectName: unknown,
    methodName: unknown,
    templateObject: unknown,
    options: Record<string, unknown>,
    htmlOptions: Record<string, unknown>,
    _block?: () => unknown,
  ) {
    super(objectName, methodName, templateObject, options);
    this._htmlOptions = htmlOptions;
  }

  /**
   * @missingRailsName options — PERMANENT
   * @missingRailsName htmlOptions — PERMANENT
   */
  override render(): unknown {
    const value = this.value();
    return this.selectContentTag(
      this.weekdayOptionsForSelect(rtest(value) ? value : this._options["selected"], {
        indexAsValue: Object.hasOwn(this._options, "indexAsValue")
          ? this._options.indexAsValue
          : false,
        dayFormat: Object.hasOwn(this._options, "dayFormat")
          ? this._options.dayFormat
          : "day_names",
        beginningOfWeek: Object.hasOwn(this._options, "beginningOfWeek")
          ? this._options.beginningOfWeek
          : RubyDate.beginningOfWeek(),
      }),
      this._options,
      this._htmlOptions,
    );
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the class above.
export interface WeekdaySelect {
  /** @internal */
  selectContentTag(
    optionTags: unknown,
    options: Record<string, unknown>,
    htmlOptions: Record<string, unknown>,
  ): unknown;
  weekdayOptionsForSelect(
    selected?: unknown,
    options?: { indexAsValue?: unknown; dayFormat?: unknown; beginningOfWeek?: unknown },
  ): SafeBuffer | string;
}

include(WeekdaySelect, SelectRenderer);
include(WeekdaySelect, FormOptionsHelper);

Tags.WeekdaySelect = WeekdaySelect;
