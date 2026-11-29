import { GearedPagination as GearedPaginationSeat } from "./namespaces.js";
function toI(value: unknown): number {
  if (typeof value === "number") return Math.trunc(value);
  const n = parseInt(String(value), 10);
  return Number.isNaN(n) ? 0 : n;
}

export class Ratios {
  static readonly DEFAULTS = [15, 30, 50, 100];

  private ratios: number[];

  constructor(ratios: unknown = null) {
    const value = ratios ?? Ratios.DEFAULTS;
    this.ratios = (Array.isArray(value) ? value : [value]).map(toI);
  }

  get(pageNumber: number): number {
    return this.ratios.at(pageNumber - 1) ?? this.fixed();
  }

  cacheKey(): string {
    return this.ratios.join("-");
  }

  size(): number {
    return this.ratios.length;
  }

  fixed(): number {
    return this.ratios.at(-1)!;
  }
}

GearedPaginationSeat.Ratios = Ratios;
