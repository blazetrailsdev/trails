import { GearedPagination as GearedPaginationSeat } from "./namespaces.js";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { toI } from "@blazetrails/ruby-compat/numeric";

export class Ratios {
  static readonly DEFAULTS = [15, 30, 50, 100];

  private ratios: number[];

  constructor(ratios: unknown = null) {
    this.ratios = rbFArray(ratios != null && ratios !== false ? ratios : Ratios.DEFAULTS).map(
      (ratio) => Number(toI(ratio)),
    );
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
