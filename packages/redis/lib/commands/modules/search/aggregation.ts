import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { DEFAULT_DIALECT } from "./dialect.js";

export class AggregateRequest {
  /** @internal */
  private _query: string;
  /** @internal */
  private _withCursor: boolean;
  /** @internal */
  private _cursorCount: number | null;
  /** @internal */
  private _cursorMaxIdle: number | null;
  /** @internal */
  private _dialect: number | null;
  /** @internal */
  private _steps: unknown[][];
  /** @internal */
  private _addScores: boolean = false;

  constructor(
    query: string = "*",
    {
      withCursor = false,
      cursorCount = null,
      cursorMaxIdle = null,
      dialect = DEFAULT_DIALECT,
      ...rest
    }: {
      withCursor?: boolean;
      cursorCount?: number | null;
      cursorMaxIdle?: number | null;
      dialect?: number | null;
    } = {},
  ) {
    rbGetKwargs(rest, []);
    this._query = query;
    this._withCursor = withCursor;
    this._cursorCount = cursorCount;
    this._cursorMaxIdle = cursorMaxIdle;
    this._dialect = dialect;
    this._steps = [];
  }

  groupBy(fields: unknown, ...reducers: Reducers[]): this {
    const step: unknown[] = ["GROUPBY", String(rbFArray(fields).length), ...rbFArray(fields)];
    for (const reducer of reducers) {
      step.push("REDUCE", reducer.name, String(reducer.args.length));
      step.push(...reducer.args);
      if (reducer.aliasName != null) step.push("AS", reducer.aliasName);
    }
    this._steps.push(step.flat(Infinity));
    return this;
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  sortBy(...sortByFields: unknown[]): this {
    const { max = null, ...rest } = (
      rbObjIsKindOf(sortByFields.at(-1), Hash) ? sortByFields.pop() : {}
    ) as { max?: number | null };
    rbGetKwargs(rest, []);
    const nargs = sortByFields.reduce<number>(
      (sum, field) => sum + (field instanceof Asc || field instanceof Desc ? 2 : 1),
      0,
    );

    const step: unknown[] = ["SORTBY", nargs];
    for (const field of sortByFields) {
      if (field instanceof Asc || field instanceof Desc) {
        step.push(field.name, field.order);
      } else {
        step.push(field);
      }
    }
    if (max != null) step.push("MAX", max);
    this._steps.push(step);
    return this;
  }

  apply(expressions: Record<string, string>): this {
    for (const [as, expression] of Object.entries(expressions)) {
      this._steps.push(["APPLY", expression, "AS", as]);
    }
    return this;
  }

  limit(offset: number, num: number): this {
    this._steps.push(["LIMIT", offset, num]);
    return this;
  }

  filter(expression: string): this {
    this._steps.push(["FILTER", expression]);
    return this;
  }

  load(...fields: unknown[]): this {
    if (fields.length === 0) {
      this._steps.push(["LOAD", "*"]);
    } else {
      fields = fields.flat(1);
      this._steps.push(["LOAD", fields.length, ...fields]);
    }
    return this;
  }

  addScores({ addScores = true, ...rest }: { addScores?: boolean } = {}): this {
    rbGetKwargs(rest, []);
    this._addScores = addScores;
    return this;
  }

  dialect(dialectVersion: number | null): this {
    this._dialect = dialectVersion;
    return this;
  }

  /** @missingRailsCall select — CONVERGEABLE calls-gate-counts-filter-sites-for-select-and-reject */
  toRedisArgs(): unknown[] {
    const args: unknown[] = [this._query];
    if (this._withCursor) {
      args.push("WITHCURSOR");
      if (this._cursorCount != null) args.push("COUNT", this._cursorCount);
      if (this._cursorMaxIdle != null) args.push("MAXIDLE", this._cursorMaxIdle);
    }
    if (this._addScores) args.push("ADDSCORES");
    const loadSteps = this._steps.filter((step) => step[0] === "LOAD");
    for (const step of loadSteps) args.push(...step);

    if (this._dialect != null) args.push("DIALECT", this._dialect);

    const otherSteps = this._steps.filter((step) => !(step[0] === "LOAD"));
    for (const step of otherSteps) args.push(...step);
    return args;
  }
}

export class Asc {
  readonly name: string;
  readonly order: string;

  constructor(name: string) {
    this.name = name;
    this.order = "ASC";
  }
}

export class Desc {
  readonly name: string;
  readonly order: string;

  constructor(name: string) {
    this.name = name;
    this.order = "DESC";
  }
}

type ReducerOptions = { aliasName?: string | null };

export class Reducers {
  /** @inventedArm rbGetKwargs — PERMANENT */
  static count({ aliasName = null, ...rest }: ReducerOptions = {}): Reducers {
    rbGetKwargs(rest, []);
    return new this("COUNT", { aliasName });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  static countDistinct(
    property: string,
    { aliasName = null, ...rest }: ReducerOptions = {},
  ): Reducers {
    rbGetKwargs(rest, []);
    return new this("COUNT_DISTINCT", property, { aliasName });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  static countDistinctish(
    property: string,
    { aliasName = null, ...rest }: ReducerOptions = {},
  ): Reducers {
    rbGetKwargs(rest, []);
    return new this("COUNT_DISTINCTISH", property, { aliasName });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  static sum(property: string, { aliasName = null, ...rest }: ReducerOptions = {}): Reducers {
    rbGetKwargs(rest, []);
    return new this("SUM", property, { aliasName });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  static min(property: string, { aliasName = null, ...rest }: ReducerOptions = {}): Reducers {
    rbGetKwargs(rest, []);
    return new this("MIN", property, { aliasName });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  static max(property: string, { aliasName = null, ...rest }: ReducerOptions = {}): Reducers {
    rbGetKwargs(rest, []);
    return new this("MAX", property, { aliasName });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  static avg(property: string, { aliasName = null, ...rest }: ReducerOptions = {}): Reducers {
    rbGetKwargs(rest, []);
    return new this("AVG", property, { aliasName });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  static stddev(property: string, { aliasName = null, ...rest }: ReducerOptions = {}): Reducers {
    rbGetKwargs(rest, []);
    return new this("STDDEV", property, { aliasName });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  static quantile(
    property: string,
    quantile: number,
    { aliasName = null, ...rest }: ReducerOptions = {},
  ): Reducers {
    rbGetKwargs(rest, []);
    return new this("QUANTILE", property, quantile, { aliasName });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  static tolist(property: string, { aliasName = null, ...rest }: ReducerOptions = {}): Reducers {
    rbGetKwargs(rest, []);
    return new this("TOLIST", property, { aliasName });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  static firstValue(
    property: string,
    {
      aliasName = null,
      sortBy = null,
      sortOrder = null,
      ...rest
    }: ReducerOptions & { sortBy?: string | null; sortOrder?: string | null } = {},
  ): Reducers {
    rbGetKwargs(rest, []);
    const args: unknown[] = [property];
    if (sortBy != null) {
      args.push("BY", sortBy);
      args.push(String(sortOrder ?? "ASC").toUpperCase());
    }
    return new this("FIRST_VALUE", ...args, { aliasName });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  static randomSample(
    property: string,
    sampleSize: number,
    { aliasName = null, ...rest }: ReducerOptions = {},
  ): Reducers {
    rbGetKwargs(rest, []);
    return new this("RANDOM_SAMPLE", property, sampleSize, { aliasName });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  static collect(
    {
      fields,
      distinct = false,
      sortBy = null,
      limit = null,
      aliasName = null,
      ...rest
    }: ReducerOptions & {
      fields: unknown;
      distinct?: boolean;
      sortBy?: unknown[] | null;
      limit?: unknown[] | null;
    } = {} as { fields: unknown },
  ): Reducers {
    rbGetKwargs({ fields, ...rest }, ["fields"], 1);
    const tokens = this.collectFieldsTokens(fields);
    if (distinct) tokens.push("DISTINCT");
    tokens.push(...this.collectSortbyTokens(sortBy));
    if (limit != null) tokens.push("LIMIT", ...limit);

    return new this("COLLECT", ...tokens, { aliasName });
  }

  /** @internal */
  private static collectFieldsTokens(fields: unknown): unknown[] {
    if (fields === ":all") return ["FIELDS", "*"];

    fields = rbFArray(fields);
    if ((fields as unknown[]).length === 0) {
      throw new ArgumentError("collect fields must be :all or a non-empty list");
    }

    return ["FIELDS", String((fields as unknown[]).length), ...(fields as unknown[])];
  }

  /** @internal */
  private static collectSortbyTokens(sortBy: unknown[] | null): unknown[] {
    if (sortBy == null || sortBy.length === 0) return [];

    const sortTokens = sortBy.flatMap((field) =>
      field instanceof Asc || field instanceof Desc ? [field.name, field.order] : [field],
    );
    return ["SORTBY", String(sortTokens.length), ...sortTokens];
  }

  readonly name: string;
  readonly args: unknown[];
  aliasName: string | null;

  constructor(name: string, ...args: unknown[]) {
    const { aliasName = null, ...rest } = (
      rbObjIsKindOf(args.at(-1), Hash) ? args.pop() : {}
    ) as ReducerOptions;
    rbGetKwargs(rest, []);
    this.name = name;
    this.args = args;
    this.aliasName = aliasName;
  }

  as(aliasName: string): this {
    this.aliasName = aliasName;
    return this;
  }
}

export class Cursor {
  cid: unknown;
  count: number;

  constructor(cid: unknown) {
    this.cid = cid;
    this.count = 0;
  }

  buildArgs(): unknown[] {
    const args: unknown[] = [String(this.cid)];
    if (this.count > 0) args.push("COUNT", String(this.count));
    return args;
  }
}
