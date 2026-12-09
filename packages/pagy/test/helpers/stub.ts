import { include } from "@blazetrails/ruby-compat/include";

import { Pagy } from "../../lib/index.js";
import type { NumericHelpers, Options } from "../../lib/index.js";
import type { ALambda } from "../../lib/toolbox/helpers/support/a-lambda.js";

export type { ALambda };

export interface Vars {
  options?: Options;
  count?: number | null;
  page?: number;
  limit?: number;
  last?: number | null;
  in?: number;
  from?: unknown;
  to?: unknown;
  previous?: number | null;
  next?: unknown;
}

export class StubPagy extends Pagy {
  constructor(vars: Vars = {}) {
    super();
    for (const [key, value] of Object.entries(vars)) {
      (this as unknown as Record<string, unknown>)[`_${key}`] = value;
    }
  }

  get previous(): number | null {
    return this._previous ?? null;
  }
  set previous(value: number | null) {
    this._previous = value;
  }

  override get next(): unknown {
    return this._next ?? null;
  }
  set next(value: unknown) {
    this._next = value;
  }

  get last(): number | null {
    return this._last ?? null;
  }
  set last(value: number | null) {
    this._last = value;
  }

  get count(): number | null {
    return this._count ?? null;
  }

  get from(): unknown {
    return this._from ?? null;
  }

  get to(): unknown {
    return this._to ?? null;
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging
export interface NumericStubPagy extends NumericHelpers {}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class NumericStubPagy extends StubPagy {}
include(NumericStubPagy, Pagy.NumericHelpers);
