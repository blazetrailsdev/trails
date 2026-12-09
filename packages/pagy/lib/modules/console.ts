import { include } from "@blazetrails/ruby-compat/include";

import { Pagy } from "../pagy.js";
import type { Params } from "../pagy.js";
import { Method } from "../toolbox/paginators/method.js";

export class Collection extends Array<unknown> {
  /** @internal */
  private _collection: unknown[];

  constructor(arr: unknown[] | number = Array.from({ length: 1000 }, (_, i) => i + 1)) {
    super();
    if (Array.isArray(arr)) this.push(...arr);
    this._collection = [...this];
    Object.defineProperty(this, "_collection", { enumerable: false });
  }

  /** @noRailsEquivalent PERMANENT */
  static override get [Symbol.species](): ArrayConstructor {
    return Array;
  }

  offset(value: number): this {
    this._collection = this.slice(value);
    return this;
  }

  limit(value: number): unknown[] {
    return this._collection.slice(0, value);
  }

  count(..._rest: unknown[]): number {
    return this.length;
  }
}

interface ConsoleHost {
  _request?: { baseUrl: string; path: string; params: Params };
}

export const Console = {
  Collection,

  get request(): { baseUrl: string; path: string; params: Params } {
    const self = this as ConsoleHost;
    return (self._request ||= {
      baseUrl: "http://www.example.com",
      path: "/path",
      params: { example: "123" },
    });
  },

  get params(): Params {
    return (this as unknown as { request: { params: Params } }).request.params;
  },

  get collection(): typeof Collection {
    return Collection;
  },
};

include(Console, Method);

Pagy.Console = Console;
