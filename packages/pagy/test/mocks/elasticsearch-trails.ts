import { extend } from "@blazetrails/ruby-compat/include";

import { Pagy } from "../../lib/index.js";
import { isKey, RESULTS } from "./results.js";

type Hash = Record<string, unknown>;

export class DslSearch {
  constructor(private readonly hash: Hash) {}

  toHash(): Hash {
    return this.hash;
  }
}

export class Search {
  readonly definition: unknown;
  readonly options: Hash;
  readonly results: string[];

  constructor(query: unknown, options: Hash = {}) {
    this.definition = query;
    this.options = options;

    let defHash: Hash;
    if (query instanceof DslSearch) {
      defHash = query.toHash();
    } else if (typeof query === "object" && query !== null) {
      defHash = query as Hash;
    } else {
      defHash = {};
    }

    const container = (defHash.body as Hash | undefined) || defHash;
    const from = (container.from || options.from || 0) as number;
    const size = (container.size || options.size || 10) as number;

    const dataKey = isKey(query) ? query : "a";
    this.results = RESULTS[dataKey].slice(from, from + size);
  }
}

export class Response {
  readonly search: Search;
  rawResponse: { hits: { hits: string[]; total: unknown } };

  constructor(query: unknown, options: Hash = {}) {
    this.search = new Search(query, options);
    const key = isKey(query) ? query : "a";
    this.rawResponse = { hits: { hits: this.search.results, total: RESULTS[key].length } };
  }

  get records(): string[] {
    return this.rawResponse.hits.hits.map((r) => `R-${r}`);
  }
}

export class Model {
  static search(query: unknown, options: Hash = {}): unknown {
    return new Response(query, options);
  }
}
extend(Model, Pagy.Search);

export class ResponseES7 extends Response {
  constructor(query: unknown, options: Hash = {}) {
    super(query, options);
    const key = isKey(query) ? query : "a";
    this.rawResponse = {
      hits: { hits: this.search.results, total: { value: RESULTS[key].length } },
    };
  }
}

export class ModelES7 extends Model {
  static override search(query: unknown, options: Hash = {}): unknown {
    return new ResponseES7(query, options);
  }
}

export class ResponseES5 {
  readonly search: Search;
  readonly response: { hits: { hits: string[]; total: number } };

  constructor(query: unknown, options: Hash = {}) {
    this.search = new Search(query, options);
    const key = isKey(query) ? query : "a";
    this.response = { hits: { hits: this.search.results, total: RESULTS[key].length } };
  }
}

export class ModelES5 extends Model {
  static override search(query: unknown, options: Hash = {}): unknown {
    return new ResponseES5(query, options);
  }
}
