import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";

import { Pagy } from "../../pagy.js";
import type { Options } from "../../pagy.js";
import { Offset } from "./offset.js";

function isKeywordHash(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype
  );
}

type Call = [name: string, args: unknown[], kwargs: Record<string, unknown>, block: unknown];

export class Arguments {
  /** @internal */
  private readonly _arguments: unknown[];
  /** @internal */
  private readonly _calls: Call[];

  constructor(...args: unknown[]) {
    this._arguments = args;
    this._calls = [];
    return new Proxy(this, {
      get(target, name, receiver) {
        if (typeof name !== "string" || name in target) return Reflect.get(target, name, receiver);
        if (!target.respondToMissing(name)) return undefined;
        return (...callArgs: unknown[]) => receiver.methodMissing(name, ...callArgs);
      },
    });
  }

  toAry(): unknown[] {
    return [...this._arguments, this._calls];
  }

  respondToMissing(name: string, ..._rest: unknown[]): boolean {
    return !/^to[A-Z_]/.test(name) && name !== "then";
  }

  methodMissing(name: string, ...args: unknown[]): this {
    if (!this.respondToMissing(name)) {
      throw new NoMethodError(
        `undefined method '${name}' for an instance of Pagy::Search::Arguments`,
      );
    }

    const block = rbBlockGivenP(args.at(-1)) ? args.pop() : null;
    const last = args.at(-1);
    const kwargs = isKeywordHash(last) ? { ...(args.pop() as Record<string, unknown>) } : {};
    this._calls.push([name, args, kwargs, block]);
    return this;
  }
}

export const Search = {
  Arguments,

  pagySearch(this: unknown, ...arguments_: unknown[]): Arguments {
    const block = rbBlockGivenP(arguments_.at(-1)) ? arguments_.pop() : null;
    const last = arguments_.at(-1);
    const options = isKeywordHash(last) ? { ...(arguments_.pop() as Record<string, unknown>) } : {};
    return new Arguments(this, arguments_, options, block);
  },
};

export class SearchBase extends Offset {
  /** @internal */
  override isSearch(): boolean {
    return true;
  }
}

export class TrailsActiveSearch extends SearchBase {
  static override readonly DEFAULT: Readonly<Options> = Object.freeze({ searchMethod: "search" });
}

export class ElasticsearchTrails extends SearchBase {
  static override readonly DEFAULT: Readonly<Options> = Object.freeze({
    searchMethod: "search",
    maxResultWindow: 10_000,
  });
}

export class Meilisearch extends SearchBase {
  static override readonly DEFAULT: Readonly<Options> = Object.freeze({ searchMethod: "msSearch" });
}

export class Searchkick extends SearchBase {
  static override readonly DEFAULT: Readonly<Options> = Object.freeze({
    searchMethod: "search",
    maxResultWindow: 10_000,
  });
}

export class TypesenseTrails extends SearchBase {
  static override readonly DEFAULT: Readonly<Options> = Object.freeze({ searchMethod: "search" });
}

Pagy.Search = Search;
Pagy.SearchBase = SearchBase;
Pagy.TrailsActiveSearch = TrailsActiveSearch;
Pagy.ElasticsearchTrails = ElasticsearchTrails;
Pagy.Meilisearch = Meilisearch;
Pagy.Searchkick = Searchkick;
Pagy.TypesenseTrails = TypesenseTrails;
