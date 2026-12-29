import { createRequire } from "node:module";
import { capitalize } from "@blazetrails/ruby-compat/string/case-mapping";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { prepend } from "@blazetrails/ruby-compat/include";
import { rbInspect, TopLevel, toS } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";

import type {} from "@blazetrails/i18n";

import { Pagy } from "../../pagy.js";
import type { Options, Params } from "../../pagy.js";
import { InternalError, TrailsI18nLoadError } from "../exceptions.js";
import type { Request } from "../request.js";
import type { Time, Unit } from "./unit.js";

export type UnitName = "year" | "quarter" | "month" | "week" | "day";
export type CalendarConf = Partial<Record<UnitName, Options>> & {
  offset?: Options;
  disabled?: boolean;
  request?: Request;
};
type Period = [Time, Time];
type CountsBlock = (unit: UnitName, period: Period) => unknown;

function ivar(calendar: Calendar, name: string, value: unknown): void {
  Object.defineProperty(calendar, name, { value, writable: true, configurable: true });
}

export class Calendar {
  declare static Unit: typeof import("./unit.js").Unit;
  declare static Day: typeof import("./day.js").Day;
  declare static Week: typeof import("./week.js").Week;
  declare static Month: typeof import("./month.js").Month;
  declare static Quarter: typeof import("./quarter.js").Quarter;
  declare static Year: typeof import("./year.js").Year;

  static UNITS: UnitName[] = ["year", "quarter", "month", "week", "day"];

  declare year?: Unit;
  declare quarter?: Unit;
  declare month?: Unit;
  declare week?: Unit;
  declare day?: Unit;

  /** @internal */
  declare _conf: CalendarConf;
  /** @internal */
  declare _units: UnitName[];
  /** @internal */
  declare _period: Period;
  /** @internal */
  declare _pageKey: string;
  /** @internal */
  declare _offsetKeys: [string | null | undefined, string];

  /** @missingRailsRaise RailsI18nLoadError — PERMANENT */
  static async localizeWithTrailsI18nGem(...locales: string[]): Promise<void> {
    const I18n = TopLevel.I18n!;
    prepend(Calendar.Unit, {
      localize(time: unknown, options: Options = {}): unknown {
        return I18n.localize(time, options);
      },
    });

    let path: string | Pathname;
    try {
      path = createRequire(import.meta.url).resolve("@blazetrails/trails-i18n/package.json");
    } catch {
      throw new TrailsI18nLoadError(
        "Pagy: The package '@blazetrails/trails-i18n' must be installed if you don't use Trails",
      );
    }

    path = new Pathname(path).dirname();
    await I18n.setLoadPath([
      ...I18n.loadPath(),
      ...locales.map((locale) => toS(path.join(`dist/rails/locale/${locale}.js`))),
    ]);
  }

  /** @internal */
  static async init(
    conf: CalendarConf,
    period: Period,
    block?: CountsBlock,
  ): Promise<[Calendar, Time, Time]> {
    return await new Calendar().init(conf, period, block);
  }

  showtime(): Time {
    return this[this._units.at(-1)!]!.from;
  }

  urlAt(time: Time, options: Options = {}): string {
    const pageKeys: Record<string, number> = {};
    const unitObject = this._units.reduce<Unit | null>((parent, unit) => {
      const unitConf = this._conf[unit]!;
      unitConf.period = parent?.activePeriod() ?? this._period;
      const page = this.create(unit, unitConf).pageAt(time, options);
      unitConf.page = page;
      pageKeys[`${unit}_${this._pageKey}`] = page;

      unitConf.querify = (params: Params) => Object.assign(this.deleteOffsetPage(params), pageKeys);
      return this.create(unit, unitConf);
    }, null)!;
    return unitObject.composePageUrl(1, options);
  }

  /** @internal */
  async init(
    conf: CalendarConf,
    period: Period,
    block?: CountsBlock,
  ): Promise<[Calendar, Time, Time]> {
    ivar(this, "_conf", conf);
    ivar(
      this,
      "_units",
      Calendar.UNITS.filter((unit) => Object.hasOwn(conf, unit)),
    );
    ivar(this, "_period", period);
    ivar(
      this,
      "_pageKey",
      conf.offset!.pageKey != null && (conf.offset!.pageKey as unknown) !== false
        ? conf.offset!.pageKey
        : Pagy.DEFAULT.pageKey,
    );

    const offset: Options = { ...Pagy.OPTIONS, ...conf.offset };
    ivar(this, "_offsetKeys", [
      offset.jsonapi != null && offset.jsonapi !== false ? Pagy.JSONAPI_KEY : offset.rootKey,
      offset.pageKey != null && (offset.pageKey as unknown) !== false
        ? offset.pageKey
        : Pagy.DEFAULT.pageKey,
    ]);

    for (const unit of this._units) conf[unit]!.pageKey = `${unit}_${this._pageKey}`;
    const calendar: Partial<Record<UnitName, Unit>> = {};
    let unitObject: Unit | null = null;
    for (const [index, unit] of this._units.entries()) {
      const paramsToDelete = this._units.slice(index + 1).map((u) => conf[u]!.pageKey!);
      const unitConf = conf[unit]!;
      unitConf.querify = (up: Params) => {
        for (const key of paramsToDelete) delete up[key];
        return this.deleteOffsetPage(up);
      };
      unitConf.period = unitObject?.activePeriod() ?? this._period;
      unitConf.page = conf.request!.resolvePage(unitConf.pageKey);

      if (block != null) unitConf.counts = await block(unit, unitConf.period as Period);
      calendar[unit] = unitObject = this.create(unit, unitConf);
    }

    for (const key of Calendar.UNITS) delete this[key];
    Object.assign(this, calendar);
    return [this, unitObject!.from, unitObject!.to];
  }

  /** @internal */
  deleteOffsetPage(params: Params): Params {
    const [rootKey, pageKey] = this._offsetKeys;
    if (rootKey != null && (rootKey as unknown) !== false) {
      const root = params[rootKey];
      if (typeof root === "object" && root !== null && !Array.isArray(root)) {
        const { [pageKey]: _dropped, ...rest } = root as Params;
        params[rootKey] = rest;
      }
    } else {
      delete params[pageKey];
    }
    return params;
  }

  /** @internal */
  create(unit: string, options: Options = {}): Unit {
    if (!Calendar.UNITS.includes(unit as UnitName)) {
      throw new InternalError(
        `unit must be in ${rbInspect(Calendar.UNITS.map((u) => `:${u}`))}; got ${unit}`,
      );
    }

    const unitClass = constGet(Calendar, capitalize(unit, [])) as new (options: Options) => Unit;

    return new unitClass({ ...options, request: this._conf.request });
  }
}

Pagy.Calendar = Calendar;
