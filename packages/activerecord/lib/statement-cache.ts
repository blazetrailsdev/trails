import { Attribute, RangeError as ActiveModelRangeError } from "@blazetrails/activemodel";
import { isPlainObject } from "@blazetrails/activesupport";
import { eachWithIndex, findAll } from "@blazetrails/ruby-compat/enumerable";
import { Range } from "@blazetrails/ruby-compat/range";
import { RangeError as ARRangeError } from "./errors.js";
import type { Base } from "./base.js";
import { ActiveRecord } from "./namespaces.js";

export class Substitute {}

export class Query {
  private _sql: string;
  retryable: boolean;

  constructor(sql: string, { retryable }: { retryable: boolean }) {
    this._sql = sql;
    this.retryable = retryable;
  }

  sqlFor(_binds: unknown[], _connection: unknown): string {
    return this._sql;
  }
}

export class PartialQuery extends Query {
  private _values: unknown[];
  private _indexes: number[];

  constructor(values: unknown[], { retryable }: { retryable: boolean }) {
    super("", { retryable });
    this._values = values;
    this._indexes = findAll(
      eachWithIndex(values),
      ([thing, _i]) => thing instanceof Substitute,
    ).map((pair) => pair.at(-1) as number);
    this.retryable = retryable;
  }

  override sqlFor(binds: unknown[], connection: unknown): string {
    const val = [...this._values];
    for (const i of this._indexes) {
      let value = binds.shift();
      if (value instanceof Attribute) {
        value = value.valueForDatabase;
      }
      const conn = connection as { quote?(v: unknown): string };
      val[i] = conn.quote ? conn.quote(value) : quoteValue(value);
    }
    return val.join("");
  }
}

export class PartialQueryCollector {
  preparable = false;
  retryable = true;
  private _parts: unknown[] = [];
  private _binds: unknown[] = [];

  append(str: string): this {
    this._parts.push(str);
    return this;
  }

  addBind(obj: unknown, _block?: (index: number) => string): this {
    this._binds.push(obj);
    this._parts.push(new Substitute());
    return this;
  }

  addBinds(
    binds: unknown[],
    procForBinds?: ((v: unknown) => unknown) | null,
    _block?: (index: number) => string,
  ): this {
    const mapped = procForBinds ? binds.map(procForBinds) : binds;
    this._binds.push(...mapped);
    for (let i = 0; i < binds.length; i++) {
      if (i > 0) this._parts.push(", ");
      this._parts.push(new Substitute());
    }
    return this;
  }

  get value(): [unknown[], unknown[]] {
    return [this._parts, this._binds];
  }
}

export class Params {
  bind(): Substitute {
    return new Substitute();
  }
}

export class BindMap {
  private _indexes: number[];
  private _boundAttributes: unknown[];

  constructor(boundAttributes: unknown[]) {
    this._boundAttributes = boundAttributes;
    this._indexes = [];
    eachWithIndex(boundAttributes, (attr, i) => {
      if (
        attr instanceof Substitute ||
        (attr instanceof Attribute && attr.valueBeforeTypeCast instanceof Substitute)
      ) {
        this._indexes.push(i);
      }
    });
  }

  bind(values: unknown[]): unknown[] {
    const bas = [...this._boundAttributes];
    eachWithIndex(this._indexes, (offset, i) => {
      const attr = bas[offset];
      if (attr instanceof Attribute) {
        bas[offset] = attr.withCastValue(values[i]);
      } else {
        bas[offset] = values[i];
      }
    });
    return bas;
  }
}

export class StatementCache {
  private _queryBuilder: Query | PartialQuery;
  private _bindMap: BindMap;
  private _model: typeof Base;

  constructor(queryBuilder: Query | PartialQuery, bindMap: BindMap, model: typeof Base) {
    this._queryBuilder = queryBuilder;
    this._bindMap = bindMap;
    this._model = model;
  }

  static query(...args: ConstructorParameters<typeof Query>): Query {
    return new Query(...args);
  }

  static partialQuery(...args: ConstructorParameters<typeof PartialQuery>): PartialQuery {
    return new PartialQuery(...args);
  }

  static partialQueryCollector(): PartialQueryCollector {
    return new PartialQueryCollector();
  }

  static create(
    connection: {
      cacheableQuery(klass: unknown, arel: unknown): [unknown, unknown[]];
      preparedStatements?: boolean;
    },
    callable: (params: Params) => {
      arel(): { toSql(): string };
      model: typeof Base;
    },
  ): StatementCache {
    const relation = callable(new Params());
    const [queryBuilder, binds] = connection.cacheableQuery(this, relation.arel()) as [
      Query | PartialQuery,
      unknown[],
    ];
    const bindMap = new BindMap(binds);
    return new StatementCache(queryBuilder, bindMap, relation.model);
  }

  async execute(
    params: unknown[],
    connection: unknown,
    opts: { async?: boolean } = {},
    block?: (record: InstanceType<typeof Base>) => void,
  ): Promise<InstanceType<typeof Base>[]> {
    try {
      const bindValues = this._bindMap.bind(params);
      const sql = this._queryBuilder.sqlFor(bindValues, connection);
      const async = opts.async ?? false;
      if (async) {
        return await this._model.asyncFindBySql(
          sql,
          bindValues,
          { preparable: true, allowRetry: this._queryBuilder.retryable },
          block,
        );
      } else {
        return await this._model.findBySql(
          sql,
          bindValues,
          { preparable: true, allowRetry: this._queryBuilder.retryable },
          block,
        );
      }
    } catch (e) {
      if (e instanceof ActiveModelRangeError || e instanceof ARRangeError) return [];
      throw e;
    }
  }

  static unsupportedValue(value: unknown): true | null {
    if (
      value == null ||
      Array.isArray(value) ||
      value instanceof Range ||
      value instanceof Map ||
      isPlainObject(value) ||
      value instanceof ActiveRecord.Relation ||
      value instanceof ActiveRecord.Base
    ) {
      return true;
    }
    return null;
  }
}

function quoteValue(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "1" : "0";
  const str = String(value).replace(/'/g, "''");
  return `'${str}'`;
}
