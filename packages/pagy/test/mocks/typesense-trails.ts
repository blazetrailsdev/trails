import { extend } from "@blazetrails/ruby-compat/include";

import { Pagy } from "../../lib/index.js";

type Hash = Record<string, unknown>;

const build = (prefix: string): string[] =>
  Array.from({ length: 1000 }, (_, n) => `${prefix}-${n + 1}`);

export const RESULTS: Readonly<Record<string, string[]>> = Object.freeze({
  "*": build("doc"),
  a: build("a"),
  b: build("b"),
});

export class Results {
  private readonly page: number;
  private readonly limit: number;

  constructor(
    readonly term: string,
    readonly options: Hash = {},
  ) {
    this.page = (options.page as number) || 1;
    this.limit = (options.perPage as number) || 20;
  }

  get rawAnswer(): {
    found: number;
    page: number;
    request_params: { per_page: number };
    hits: string[];
  } {
    const allResults = RESULTS[this.term] || [];
    const offset = (this.page - 1) * this.limit;
    const hits = allResults.slice(offset, offset + this.limit);
    return {
      found: allResults.length,
      page: this.page,
      request_params: { per_page: this.limit },
      hits,
    };
  }
}

export class Model {
  static search(term: string, _queryBy: string | null = null, options: Hash = {}): Results {
    return new Results(term, options);
  }
}
extend(Model, Pagy.Search);
