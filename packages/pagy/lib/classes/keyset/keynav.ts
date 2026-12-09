import { include, prepend } from "@blazetrails/ruby-compat/include";

import { Pagy } from "../../pagy.js";
import type { NumericHelpers, Options } from "../../pagy.js";
import { Keyset } from "./keyset.js";

type Cutoff = unknown[];
type Splice = "append" | "split" | "move" | "merge" | "reset";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
export interface Keynav extends NumericHelpers {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Keynav extends Keyset {
  static readonly PRIOR_PREFIX = "prior_";
  static readonly PAGE_PREFIX = "page_";
  static readonly SPLICE: Readonly<Record<string, readonly [number, number]>> = Object.freeze({
    append: [1, 1],
    split: [0, 1],
    move: [1, 0],
    merge: [1, -1],
  });

  declare static ActiveRecord: typeof Keynav;
  declare static Sequel: typeof Keynav;

  /** @internal */
  declare _last: number;
  /** @internal */
  declare _update: unknown[];
  /** @internal */
  declare _splice?: Splice | null;
  /** @internal */
  declare _guarded?: boolean;
  /** @internal */
  declare _pageCutoff?: Cutoff | null;
  /** @internal */
  declare _nextCutoff?: Cutoff | null;

  protected constructor(set: unknown, options: Options = {}) {
    super(set, options);
  }

  static override async new<T extends Keyset>(
    this: { prototype: T },
    ...args: [set?: unknown, options?: Options]
  ): Promise<T> {
    const pagy = (await super.new.call(this, ...args)) as T & Keynav;

    if (pagy._page !== 1) pagy._previous = pagy._page - 1;
    pagy._in = pagy._records.length;
    return pagy;
  }

  get update(): unknown[] {
    return this._update;
  }

  get previous(): number | null {
    return this._previous ?? null;
  }

  get last(): number {
    return this._last;
  }

  get pages(): number {
    return this.last;
  }

  override get next(): unknown {
    void this.records;
    if (!this._more && this._page === 1) this._count = 0;
    if (this._splice != null) this.updateCutoffs();
    if (!this._more) return null;

    return (this._next ||= this._page + 1);
  }

  /** @internal */
  override isKeynav(): boolean {
    return true;
  }

  /** @internal */
  override assignPage(): void {
    const page = this._options.page;
    let storageKey: unknown = null;
    if (this.isValidPage(...(Array.isArray(page) ? page : page == null ? [] : [page]))) {
      [
        storageKey,
        this._page,
        this._last,
        this._priorCutoff = null,
        this._pageCutoff = null,
        this._nextCutoff = null,
      ] = page as [string, number, number, Cutoff?, Cutoff?, Cutoff?];
      this._guarded = (page as unknown[]).length > 5;
    } else {
      this._page = this._last = 1;
    }

    this._update = [storageKey, this._options.rootKey ?? null, this._options.pageKey];
  }

  /** @internal */
  updateCutoffs(): void {
    const cutoffs = this._splice === "merge" || !this._more ? [] : [this.extractCutoff()];
    const [deleteCount, increment] = Keynav.SPLICE[this._splice!] ?? [
      this._last - this._page,
      this._page + cutoffs.length - this._last,
    ];
    const seen = [this._priorCutoff ?? null, this._pageCutoff ?? null, this._nextCutoff ?? null];
    this._pageCutoff = this._splice === "merge" ? this._nextCutoff : (cutoffs[0] ?? null);
    this._last += increment;
    this._splice = null;
    this._update.push(this._last, [this._page, deleteCount, ...cutoffs], seen);
  }

  /** @internal */
  isValidPage(
    storageKey: unknown = null,
    page: unknown = null,
    last: unknown = null,
    ...cutoffs: unknown[]
  ): boolean {
    const size = Object.keys(this._keyset).length;
    const between = (n: number, min: number, max: number): boolean => n >= min && n <= max;
    return (
      typeof storageKey === "string" &&
      Number.isInteger(page) &&
      Number.isInteger(last) &&
      between(page as number, 1, last as number) &&
      cutoffs.every((c) => c == null || (Array.isArray(c) && c.length === size)) &&
      Array.from({ length: Math.max(cutoffs.length, 2) }, (_, i) => i).every(
        (i) => (cutoffs[i] == null) !== between((page as number) - 1 + i, 1, (last as number) - 1),
      )
    );
  }

  /** @internal */
  override async fetchRecords(): Promise<unknown[]> {
    if (this._pageCutoff == null) {
      const fetched = await super.fetchRecords();
      if (this._more) this._splice = "append";
      return fetched;
    }

    const set = this._set;
    this._more = true;
    const records = await this.fetchBetween(
      set,
      this._priorCutoff,
      this._pageCutoff,
      this._limit + 1,
    );
    if (records.length > this._limit) {
      records.pop();
      this._splice = this._guarded ? "split" : "move";
    } else if (this._guarded && records.length < this._limit) {
      const room = this._limit - records.length;
      const more = await this.fetchBetween(set, this._pageCutoff, this._nextCutoff, room + 1);
      if (this._nextCutoff != null && records.length === 0 && more.length === 0) {
        this._set = set;
        this._splice = "reset";
        return await super.fetchRecords();
      } else if (more.length <= room) {
        records.push(...more);
        this._splice = "merge";
        this._more = this._nextCutoff != null;
      } else if (this._nextCutoff == null || records.length === 0) {
        more.pop();
        records.push(...more);
        this._splice = "move";
      }
    }
    return records;
  }

  /** @internal */
  async fetchBetween(
    set: Keyset["_set"],
    priorCutoff: Cutoff | null | undefined,
    pageCutoff: Cutoff | null | undefined,
    limit: number,
  ): Promise<unknown[]> {
    this._set = set;
    const predicates: string[] = [];
    const arguments_: Record<string, unknown> = {};

    if (priorCutoff != null) {
      predicates.push(`(${this.composePredicate(Keynav.PRIOR_PREFIX)})`);
      Object.assign(arguments_, this.argumentsFrom(priorCutoff, Keynav.PRIOR_PREFIX));
    }

    if (pageCutoff != null) {
      predicates.push(`NOT (${this.composePredicate(Keynav.PAGE_PREFIX)})`);
      Object.assign(arguments_, this.argumentsFrom(pageCutoff, Keynav.PAGE_PREFIX));
    }

    this.applyWhere(predicates.join(" AND "), arguments_);
    return await this._set.limit(limit).toArray();
  }

  static {
    include(this, Pagy.NumericHelpers);
    if (Pagy.Deprecated?.Keynav != null) prepend(this, Pagy.Deprecated.Keynav);
  }
}

export class ActiveRecord extends Keynav {}
export class Sequel extends Keynav {}
Keynav.ActiveRecord = ActiveRecord;
Keynav.Sequel = Sequel;

Keyset.Keynav = Keynav;
