import { TopLevel } from "@blazetrails/ruby-compat/object";
import { OptionError } from "../../../classes/exceptions.js";
import type { Options, Pagy } from "../../../pagy.js";
import { SERIES_SLOTS } from "./series.js";
import type { SeriesItem } from "./series.js";

type Steps = Record<number, number> | Map<number, number>;

/** @internal */
export function sequels(
  this: Pagy,
  options: Options = {},
): [number[], SeriesItem[][], string[][] | null] {
  const {
    slots = this._options.slots != null && (this._options.slots as unknown) !== false
      ? (this._options.slots as number)
      : SERIES_SLOTS,
    compact = this._options.compact,
    steps = this._options.steps != null && this._options.steps !== false
      ? (this._options.steps as Steps)
      : { 0: slots },
  } = options as { slots?: number; compact?: unknown; steps?: Steps };
  const pairs: [number, number][] =
    steps instanceof Map
      ? [...steps.entries()]
      : Object.entries(steps).map(([width, stepSlots]) => [Number(width), stepSlots]);
  if (!pairs.some(([width]) => width === 0)) {
    throw new OptionError(this, "steps", "to define the 0 width", steps);
  }

  const widths: number[] = [];
  const series: SeriesItem[][] = [];
  for (const [width, stepSlots] of pairs.sort(([a], [b]) => a - b).reverse()) {
    widths.push(width);
    series.push(this.series({ slots: stepSlots, compact }));
  }
  return [widths, series, this.pageLabels(series)];
}

/** @internal */
export function pageLabels(this: Pagy, series: SeriesItem[][]): string[][] | null {
  if (!this.isCalendar()) return null;

  return series.map((s) => s.map((_1) => (_1 === "gap" ? "gap" : this.pageLabel(_1))));
}

/** @internal */
export function wrapSeriesNavJs(
  this: Pagy,
  tokens: Record<string, string>,
  navClasses: string,
  options: Options = {},
): string {
  const {
    id = null,
    ariaLabel = null,
    ...rest
  } = options as Options & {
    id?: string | false | null;
    ariaLabel?: string | false | null;
  };
  return `<nav${id != null && id !== false ? ` id="${id}"` : ""} class="${navClasses}" ${this.navAriaLabelAttribute({ ariaLabel })} ${(() => {
    const data: unknown[] = [
      "snj",
      Object.values(tokens),
      TopLevel.Pagy!.PAGE_TOKEN,
      this.sequels(rest),
    ];
    if (this.isKeynav()) data.push(this._update);
    return this.dataPagyAttribute(...data);
  })()}></nav>`;
}
