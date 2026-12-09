import { extend } from "@blazetrails/ruby-compat/include";

import { Pagy } from "../../lib/index.js";
import { RESULTS } from "./results.js";

type Hash = Record<string, unknown>;

export class Results {
  private readonly page: number;
  private readonly limit: number;

  constructor(
    readonly term: string,
    readonly options: Hash = {},
  ) {
    this.page = (options.page as number) || 1;
    this.limit = (options.hitsPerPage as number) || 20;
  }

  get rawAnswer(): {
    totalHits: number;
    hitsPerPage: number;
    page: number;
    hits: string[];
    totalPages: number;
  } {
    const allResults = RESULTS[this.term] || [];
    const offset = (this.page - 1) * this.limit;
    const hits = allResults.slice(offset, offset + this.limit);
    return {
      totalHits: allResults.length,
      hitsPerPage: this.limit,
      page: this.page,
      hits,
      totalPages: Math.ceil(allResults.length / this.limit),
    };
  }

  get hits(): string[] {
    return this.rawAnswer.hits;
  }
}

export class Model {
  static msSearch(term: string, options: Hash = {}): Results {
    return new Results(term, options);
  }
}
extend(Model, Pagy.Search);
