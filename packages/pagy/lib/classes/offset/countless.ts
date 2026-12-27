import { isModuleIncluded, prepend } from "@blazetrails/ruby-compat/include";

import { EscapedValue } from "../../modules/abilities/linkable.js";
import { Pagy } from "../../pagy.js";
import type { Options } from "../../pagy.js";
import { Offset } from "./offset.js";

interface CountlessCollection {
  offset(value: number): { limit(value: number): unknown };
}

async function toA(collection: unknown): Promise<unknown[]> {
  return Array.isArray(collection)
    ? collection
    : await (collection as { toArray(): Promise<unknown[]> }).toArray();
}

export class Countless extends Offset {
  /** @internal */
  declare uptoMaxPages: (value: number | null) => number | null;

  /**
   * @inlinedFrom Pagy::Deprecated::Countless#initialize pagy/43.8.9/gem/lib/pagy/deprecated.rb:43-47
   * @inventedArm if — PERMANENT
   */
  constructor(options: Options = {}) {
    super(options);
    this.assignOptions(options);
    this.assignAndCheck({ limit: 1, page: 1 });
    if (this._options.headless == null || this._options.headless === false) {
      this._last = this._options.last as number;
    }
    this.assignOffset();
    if (
      Pagy.Deprecated?.Countless != null &&
      isModuleIncluded(new.target, Pagy.Deprecated.Countless)
    ) {
      this._page = this.uptoMaxPages(this._page)!;
      if (this._options.headless == null || this._options.headless === false) {
        this._last = this.uptoMaxPages(this._last)!;
      }
    }
  }

  override records(collection: unknown): unknown {
    if (this._options.headless != null && this._options.headless !== false) {
      return super.records(collection);
    }

    return (async () => {
      const fetched = await toA(
        (collection as CountlessCollection).offset(this._offset).limit(this._limit + 1),
      );
      this.finalize(fetched.length);
      return fetched.slice(0, this._limit);
    })();
  }

  /** @internal */
  override isCountless(): boolean {
    return true;
  }

  /** @internal */
  finalize(fetchedSize: number): this {
    if (fetchedSize === 0 && this._page === 1) this._count = 0;

    if (!this.isInRange(() => fetchedSize > 0 || this._page === 1)) {
      this.assignEmptyPageVariables();
      return this;
    }

    const past = this._last != null && this._page < this._last;
    const more = fetchedSize > this._limit;
    if (!(past && more)) this._last = more ? this._page + 1 : this._page;
    this._in = Math.min(fetchedSize, this._limit);
    this._from = this._in === 0 ? 0 : this._offset + 1;
    this._to = this._offset + this._in;
    this.assignPreviousAndNext();

    return this;
  }

  /** @internal */
  override assignEmptyPageVariables(): void {
    this._in = this._from = this._to = 0;
    const targetLast = Math.max(this._page - 1, 1);
    this._last = Math.min(
      this._last != null && (this._last as unknown) !== false ? this._last : targetLast,
      targetLast,
    );
    this._previous = this._last;
  }

  /** @internal */
  override composePageParam(page: unknown): unknown {
    return new EscapedValue(
      `${page != null && page !== false ? (page as number) : 1}+${this._last ?? ""}`,
    );
  }

  static {
    if (Pagy.Deprecated?.Countless != null) prepend(this, Pagy.Deprecated.Countless);
  }
}

Offset.Countless = Countless;
