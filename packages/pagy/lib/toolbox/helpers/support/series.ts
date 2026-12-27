import { OptionError } from "../../../classes/exceptions.js";
import type { Options, Pagy } from "../../../pagy.js";

export const SERIES_SLOTS = 7;

export type SeriesItem = number | string;

/** @internal */
export function series(this: Pagy, options: Options = {}): SeriesItem[] {
  const {
    slots = this._options.slots != null && (this._options.slots as unknown) !== false
      ? (this._options.slots as number)
      : SERIES_SLOTS,
    compact = this._options.compact,
  } = options as { slots?: number; compact?: unknown };
  if (!(Number.isInteger(slots) && slots >= 0)) {
    throw new OptionError(this, "slots", "to be an Integer >= 0", slots);
  }
  if (slots === 0) return [];

  const series: SeriesItem[] = [];
  const last = this._last!;
  if (slots >= last) {
    for (let i = 1; i <= last; i++) series.push(i);
  } else {
    const half = Math.floor((slots - 1) / 2);
    let start: number;
    if (this._page <= half) {
      start = 1;
    } else if (this._page > last - slots + half) {
      start = last - slots + 1;
    } else {
      start = this._page - half;
    }
    for (let i = start; i < start + slots; i++) series.push(i);

    if (!((compact != null && compact !== false) || slots < SERIES_SLOTS)) {
      series[0] = 1;
      if (series[1] !== 2) series[1] = "gap";
      if (series.at(-2) !== last - 1) series[series.length - 2] = "gap";
      series[series.length - 1] = last;
    }
  }
  const current = series.indexOf(this._page);
  if (current >= 0) series[current] = String(this._page);
  return series;
}
