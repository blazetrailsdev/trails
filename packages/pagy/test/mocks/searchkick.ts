import { extend } from "@blazetrails/ruby-compat/include";

import { Pagy } from "../../lib/index.js";
import { RESULTS } from "./results.js";

type Hash = Record<string, unknown>;

class BaseResults {
  protected readonly entries: string[];
  protected readonly _options: { page: number; perPage: number } & Hash;
  private readonly _results: string[];

  constructor(query: string, ...rest: unknown[]) {
    const block = typeof rest.at(-1) === "function" ? (rest.pop() as () => string) : null;
    const options = (rest[0] ?? {}) as Hash;
    if (query === "*") query = "a";
    this.entries = RESULTS[query];
    this._options = { page: 1, perPage: 10, ...options };
    const from = this._options.perPage * ((this._options.page || 1) - 1);
    const results = this.entries.slice(from, from + this._options.perPage);
    const addition = block ? block() : "";
    this._results = results.map((r) => `${addition}${r}`);
  }

  get results(): string[] {
    return this._results.map((r) => `R-${r}`);
  }

  get records(): string[] {
    return this.results;
  }

  get totalCount(): number {
    return this.entries.length;
  }
}

export class Results extends BaseResults {
  get options(): { page: number; perPage: number } & Hash {
    return this._options;
  }
}

export class ResultsV6 extends BaseResults {
  get perPage(): number {
    return this._options.perPage;
  }

  get currentPage(): number {
    return this._options.page;
  }
}

export class Model {
  static search(query: string, ...rest: unknown[]): Results {
    return new Results(query, ...rest);
  }
}
extend(Model, Pagy.Search);

export class ModelV6 {
  static search(query: string, ...rest: unknown[]): ResultsV6 {
    return new ResultsV6(query, ...rest);
  }
}
extend(ModelV6, Pagy.Search);
