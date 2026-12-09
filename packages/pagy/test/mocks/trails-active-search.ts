import { extend } from "@blazetrails/ruby-compat/include";

import { Pagy } from "../../lib/index.js";
import { RESULTS } from "./results.js";

export class Results implements Iterable<string> {
  readonly total: number;
  readonly _limit: number;
  readonly _offset: number | null;
  private readonly records: string[];

  constructor(entries: string[], { limit, offset }: { limit: number; offset: number | null }) {
    this.total = entries.length;
    this._limit = limit;
    this._offset = offset;
    this.records = entries.slice(offset ?? 0, (offset ?? 0) + limit);
  }

  [Symbol.iterator](): Iterator<string> {
    return this.records[Symbol.iterator]();
  }
}

interface QueryOptions {
  prefix?: string | null;
  limit?: number;
  offset?: number | null;
  conditions?: string[];
  order?: string | null;
}

export class Query {
  private readonly options: Required<QueryOptions>;

  constructor(
    private readonly query: string,
    { prefix = null, limit = 10, offset = null, conditions = [], order = null }: QueryOptions = {},
  ) {
    this.options = { prefix, limit, offset, conditions, order };
  }

  limit(value: number): Query {
    return this.spawn({ limit: value });
  }

  offset(value: number): Query {
    return this.spawn({ offset: value });
  }

  filter(conditions: { suffix: string }): Query {
    return this.spawn({ conditions: [...this.options.conditions, conditions.suffix] });
  }

  sort(value: string): Query {
    return this.spawn({ order: value });
  }

  get results(): Results {
    const { prefix, limit, offset, conditions, order } = this.options;
    let entries = RESULTS[this.query].filter((r) =>
      conditions.every((suffix) => r.endsWith(suffix)),
    );
    if (order === "desc") entries = [...entries].reverse();
    return new Results(
      entries.map((r) => `${prefix ?? ""}${r}`),
      { limit, offset },
    );
  }

  private spawn(changes: QueryOptions): Query {
    return new Query(this.query, { ...this.options, ...changes });
  }
}

export class Model {
  static search(...args: unknown[]): Query {
    const block = typeof args.at(-1) === "function" ? (args.pop() as () => string) : null;
    const last = args.at(-1);
    const options = (typeof last === "object" && last !== null ? args.pop() : {}) as {
      prefix?: string | null;
    };
    const query = (args[0] as string | undefined) ?? null;
    const prefix = `${options.prefix ?? ""}${block ? block() : ""}`;
    return new Query(query || "a", { prefix });
  }
}
extend(Model, Pagy.Search);
