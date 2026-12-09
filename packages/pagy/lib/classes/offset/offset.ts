import { include, prepend } from "@blazetrails/ruby-compat/include";
import type { Included } from "@blazetrails/ruby-compat/include";

import { Rangeable } from "../../modules/abilities/rangeable.js";
import { Shiftable } from "../../modules/abilities/shiftable.js";
import { Pagy } from "../../pagy.js";
import type { NumericHelpers, Options } from "../../pagy.js";

interface OffsetCollection {
  offset(value: number): { limit(value: number): unknown };
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Offset
  extends Included<typeof Rangeable>, Included<typeof Shiftable>, NumericHelpers {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Offset extends Pagy {
  static override readonly DEFAULT: Readonly<Options> = Object.freeze({ page: 1 });
  static readonly MAX_OFFSET = 2 ** 63 - 1;

  static readonly Rangeable = Rangeable;
  static readonly Shiftable = Shiftable;
  declare static Countless: typeof import("./countless.js").Countless;
  declare static Countish: typeof import("./countish.js").Countish;

  /** @internal */
  declare _offset: number;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _count: number | null;
  /** @internal */
  declare _from: number;
  /** @internal */
  declare _to: number;
  /** @internal */
  declare _last: number;
  /** @internal */
  declare _inRange?: boolean;

  /** @inventedArm isCountless — PERMANENT */
  constructor(options: Options = {}) {
    super();
    if (this.isCountless()) return;

    this.assignOptions(options);
    this.assignAndCheck({ limit: 1, count: 0, page: 1 });
    this.assignLast();
    this.assignOffset();

    if (!this.isInRange(() => this._page <= this._last)) {
      this.assignEmptyPageVariables();
      return;
    }

    this._from = Math.min(this._offset + 1, this._count!);
    this._to = Math.min(this._offset + this._limit, this._count!);
    this._in = Math.min(this._to - this._from + 1, this._count!);

    this.assignPreviousAndNext();
  }

  get offset(): number {
    return this._offset;
  }

  get count(): number | null {
    return this._count ?? null;
  }

  get from(): number {
    return this._from;
  }

  get to(): number {
    return this._to;
  }

  get previous(): number | null {
    return this._previous ?? null;
  }

  get last(): number {
    return this._last ?? (null as never);
  }

  get pages(): number {
    return this.last;
  }

  records(collection: unknown): unknown {
    return (collection as OffsetCollection).offset(this._offset).limit(this._limit);
  }

  /** @internal */
  override isOffset(): boolean {
    return true;
  }

  /** @internal */
  assignLast(): void {
    this._last = Math.max(Math.ceil(this._count! / this._limit), 1);
  }

  /** @internal */
  assignOffset(): void {
    this._offset = Math.min(this._limit * (this._page - 1), Offset.MAX_OFFSET);
  }

  /** @internal */
  assignEmptyPageVariables(): void {
    this._in = this._from = this._to = 0;
    this._offset = Math.min(this._count!, Offset.MAX_OFFSET);
    this._previous = this._last;
  }

  static {
    include(this, Rangeable);
    include(this, Shiftable);
    include(this, Pagy.NumericHelpers);
    if (Pagy.Deprecated?.Offset != null) prepend(this, Pagy.Deprecated.Offset);
  }
}

Pagy.Offset = Offset;
