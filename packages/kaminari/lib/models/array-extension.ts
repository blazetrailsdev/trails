import {
  attrInternalAccessor,
  extend,
  I18n,
  include,
  pluralize,
  reverseMerge,
} from "@blazetrails/activesupport";
import { arySlice } from "@blazetrails/ruby-compat/array";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { rbStrToI } from "@blazetrails/ruby-compat/string/convert";
import { Kaminari } from "../namespaces.js";
import { ConfigurationMethods } from "./configuration-methods.js";
import { PageScopeMethods, type PageScope } from "./page-scope-methods.js";

export interface PaginateArrayOptions {
  limit?: unknown;
  offset?: unknown;
  totalCount?: number | null;
  padding?: unknown;
}

export interface PaginatableArray<T = unknown> extends PageScope {
  limitValue: number;
  offsetValue: number;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _per?: number | null;
  /** @internal */
  _maxPerPage?: number | null;
  paginatesPer(val: number | null): void;
  defaultPerPage(): number;
  maxPerPage(): number | null;
  maxPages(val?: number | null | "none"): number | null;
  /** @noRailsEquivalent PERMANENT */
  page(num?: unknown): PaginatableArray<T>;
}

export class PaginatableArray<T = unknown> extends Array<T> {
  static readonly ENTRY = "entry";

  /** @noRailsEquivalent PERMANENT */
  static override get [Symbol.species](): ArrayConstructor {
    return Array;
  }

  static {
    include(this, ConfigurationMethods.ClassMethods);
    attrInternalAccessor.call(this.prototype, "limitValue", "offsetValue");
  }

  declare private _originalArray: T[];
  declare private _limitValue: number;
  declare private _offsetValue: number;
  declare private _totalCount: number | null;
  declare private _padding: number;

  constructor(
    originalArray: T[] = [],
    { limit = null, offset = null, totalCount = null, padding = null }: PaginateArrayOptions = {},
  ) {
    super();
    this._originalArray = originalArray;
    this._limitValue = Number(toI(limit ?? this.defaultPerPage()));
    this._offsetValue = Number(toI(offset));
    this._totalCount = totalCount;
    this._padding = Number(toI(padding));

    if (limit != null && offset != null) {
      extend(this, PageScopeMethods);
    }

    let slice: T[] | null = originalArray;
    if (this._totalCount != null && this._totalCount <= originalArray.length) {
      slice = arySlice(
        originalArray.slice(0, this._totalCount),
        this._offsetValue,
        this._limitValue,
      ) as T[] | null;
    }

    if (this._totalCount == null) {
      slice = arySlice(originalArray, this._offsetValue, this._limitValue) as T[] | null;
    }

    for (const entry of slice ?? []) this.push(entry);
  }

  entryName(options: Record<string, unknown> = {}): string {
    return I18n.t(
      "helpers.page_entries_info.entry",
      reverseMerge(options, {
        default: pluralize(PaginatableArray.ENTRY, options.count as number | null),
      }),
    ) as string;
  }

  static {
    Object.defineProperty(this.prototype, Kaminari.config().pageMethodName, {
      value(this: PaginatableArray, num: unknown = 1): PaginatableArray {
        num =
          typeof num === "string"
            ? rbStrToI(num)
            : num == null || typeof num === "number" || rbObjRespondTo(num, "toI")
              ? toI(num)
              : 1;
        const page = Number(num) - 1;
        return this.offset(this.limitValue * (page < 0 ? 0 : page));
      },
      writable: true,
      configurable: true,
    });
  }

  limit(num: unknown): PaginatableArray<T> {
    return this.spawn({ limit: num, offset: this._offsetValue });
  }

  isPaginated(): boolean {
    return false;
  }

  totalCount(): number {
    return this._totalCount ?? this._originalArray.length;
  }

  offset(num: unknown): PaginatableArray<T> {
    return this.spawn({ limit: this._limitValue, offset: num });
  }

  /** @internal */
  private spawn({ limit, offset }: { limit: unknown; offset: unknown }): PaginatableArray<T> {
    const array = new (this.constructor as typeof PaginatableArray)<T>(this._originalArray, {
      limit,
      offset,
      totalCount: this._totalCount,
      padding: this._padding,
    });
    if (Object.hasOwn(this, "_per")) array._per = this._per;
    if (Object.hasOwn(this, "_maxPerPage")) array._maxPerPage = this._maxPerPage;
    return array;
  }
}

export function paginateArray<T>(
  array: T[],
  { limit = null, offset = null, totalCount = null, padding = null }: PaginateArrayOptions = {},
): PaginatableArray<T> {
  return new PaginatableArray(array, { limit, offset, totalCount, padding });
}

Object.assign(Kaminari, { paginateArray });
