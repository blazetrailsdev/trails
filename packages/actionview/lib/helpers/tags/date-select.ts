import { Tags } from "../../namespaces.js";
import { htmlSafe } from "@blazetrails/activesupport";
import { Date as RubyDate, Time } from "@blazetrails/date";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { rbFSend, rbModName, rtest } from "@blazetrails/ruby-compat/object";

import { DateTimeSelector } from "../date-helper.js";
import { Base } from "./base.js";
import { SelectRenderer } from "./select-renderer.js";

export class DateSelect extends Base {
  declare protected static _selectType?: string;
  private _htmlOptions: Record<string, unknown>;

  constructor(
    objectName: unknown,
    methodName: unknown,
    templateObject: unknown,
    options: Record<string, unknown>,
    htmlOptions: Record<string, unknown>,
  ) {
    super(objectName, methodName, templateObject, options);
    this._htmlOptions = htmlOptions;
  }

  /**
   * @missingRailsName options — PERMANENT
   * @missingRailsName htmlOptions — PERMANENT
   */
  override render(): unknown {
    const selectType = this.selectType();
    const selector = this.datetimeSelector(this._options, this._htmlOptions);
    const html = rbFSend(selector, `select${selectType[0].toUpperCase()}${selectType.slice(1)}`);
    return this.errorWrapping(htmlSafe(String(html)));
  }

  static selectType(): string {
    if (!Object.hasOwn(this, "_selectType")) {
      this._selectType = rbModName(this)!.split("::").at(-1)!.replace("Select", "").toLowerCase();
    }
    return this._selectType!;
  }

  /** @internal */
  private selectType(): string {
    return (this.constructor as typeof DateSelect).selectType();
  }

  /** @internal */
  private datetimeSelector(
    options: Record<string, unknown>,
    htmlOptions: Record<string, unknown>,
  ): DateTimeSelector {
    const datetime = fetch(
      options,
      "selected",
      block(() => {
        const value = this.value();
        return rtest(value) ? value : this.defaultDatetime(options);
      }),
    );
    this._autoIndex ??= null;

    options = { ...options };
    options["fieldName"] = this._methodName;
    options["includePosition"] = true;
    if (!rtest(options["prefix"])) options["prefix"] = this._objectName;
    if (this._autoIndex != null && !Object.hasOwn(options, "index")) {
      options["index"] = this._autoIndex;
    }

    return new DateTimeSelector(datetime, options, htmlOptions);
  }

  /** @internal */
  private defaultDatetime(options: Record<string, unknown>): unknown {
    if (rtest(options["includeBlank"]) || rtest(options["prompt"])) return;

    const optionsDefault = options["default"];
    if (optionsDefault == null) {
      return Time.current();
    } else if (optionsDefault instanceof RubyDate || optionsDefault instanceof Time) {
      return optionsDefault;
    } else {
      const default_ = { ...(optionsDefault as Record<string, unknown>) };

      if (!rtest(default_["min"])) default_["min"] = default_["minute"];
      if (!rtest(default_["sec"])) default_["sec"] = default_["second"];

      const time = Time.current();

      for (const key of ["year", "month", "day", "hour", "min", "sec"]) {
        if (!rtest(default_[key])) default_[key] = rbFSend(time, key);
      }

      return Time.utc(
        default_["year"] as number,
        default_["month"] as number,
        default_["day"] as number,
        default_["hour"] as number,
        default_["min"] as number,
        default_["sec"] as number,
      );
    }
  }
}

include(DateSelect, SelectRenderer);

Tags.DateSelect = DateSelect;
