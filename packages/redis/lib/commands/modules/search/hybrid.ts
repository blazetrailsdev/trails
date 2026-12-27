import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import type { Reducers } from "./aggregation.js";

export class HybridSearchQuery {
  readonly queryString: string;
  /** @internal */
  private _scorer: string | null;
  /** @internal */
  private _yieldScoreAs: string | null;

  constructor(
    queryString: string,
    {
      scorer = null,
      yieldScoreAs = null,
      ...rest
    }: { scorer?: string | null; yieldScoreAs?: string | null } = {},
  ) {
    rbGetKwargs(rest, []);
    this.queryString = queryString;
    this._scorer = scorer;
    this._yieldScoreAs = yieldScoreAs;
  }

  scorer(scorer: string): this {
    this._scorer = scorer;
    return this;
  }

  yieldScoreAs(aliasName: string): this {
    this._yieldScoreAs = aliasName;
    return this;
  }

  args(): unknown[] {
    const result: unknown[] = ["SEARCH", this.queryString];
    if (this._scorer != null) result.push("SCORER", this._scorer);
    if (this._yieldScoreAs != null) result.push("YIELD_SCORE_AS", this._yieldScoreAs);
    return result;
  }
}

export class HybridVsimQuery {
  readonly vectorField: string;
  readonly vectorData: unknown;
  /** @internal */
  private _vsimMethodParams: unknown[] | null;
  /** @internal */
  private _filter: HybridFilter | null;
  /** @internal */
  private _yieldScoreAs: string | null;

  constructor({
    vectorFieldName,
    vectorData,
    vsimSearchMethod = null,
    vsimSearchMethodParams = null,
    filter = null,
    yieldScoreAs = null,
    ...rest
  }: {
    vectorFieldName: string;
    vectorData: unknown;
    vsimSearchMethod?: string | null;
    vsimSearchMethodParams?: Record<string, unknown> | null;
    filter?: HybridFilter | null;
    yieldScoreAs?: string | null;
  }) {
    rbGetKwargs({ vectorFieldName, vectorData, ...rest }, ["vectorFieldName", "vectorData"], 2);
    this.vectorField = vectorFieldName;
    this.vectorData = vectorData;
    this._vsimMethodParams = null;
    this._filter = filter;
    this._yieldScoreAs = yieldScoreAs;

    if (vsimSearchMethod != null && vsimSearchMethodParams != null) {
      this.vsimMethodParams(vsimSearchMethod, vsimSearchMethodParams);
    }
  }

  vsimMethodParams(method: string, kwargs: Record<string, unknown> = {}): this {
    this._vsimMethodParams = [String(method).toUpperCase()];
    if (Object.keys(kwargs).length > 0) {
      this._vsimMethodParams.push(Object.keys(kwargs).length * 2);
      for (const [key, value] of Object.entries(kwargs)) {
        this._vsimMethodParams.push(key.replace(/([a-z\d])([A-Z])/g, "$1_$2").toUpperCase(), value);
      }
    }
    return this;
  }

  filter(flt: HybridFilter): this {
    this._filter = flt;
    return this;
  }

  yieldScoreAs(aliasName: string): this {
    this._yieldScoreAs = aliasName;
    return this;
  }

  args(): unknown[] {
    const result: unknown[] = ["VSIM", this.vectorField, this.vectorData];
    if (this._vsimMethodParams) result.push(...this._vsimMethodParams);
    if (this._filter) result.push(...this._filter.args);
    if (this._yieldScoreAs != null) result.push("YIELD_SCORE_AS", this._yieldScoreAs);
    return result;
  }
}

export class HybridQuery {
  /** @internal */
  private _searchQuery: HybridSearchQuery;
  /** @internal */
  private _vectorSimilarityQuery: HybridVsimQuery;

  constructor(searchQuery: HybridSearchQuery, vectorSimilarityQuery: HybridVsimQuery) {
    this._searchQuery = searchQuery;
    this._vectorSimilarityQuery = vectorSimilarityQuery;
  }

  args(): unknown[] {
    const result: unknown[] = [];
    result.push(...this._searchQuery.args());
    result.push(...this._vectorSimilarityQuery.args());
    return result;
  }
}

export const CombinationMethods = Object.freeze({ RRF: "RRF", LINEAR: "LINEAR" } as const);

export const VectorSearchMethods = Object.freeze({ KNN: "KNN", RANGE: "RANGE" } as const);

export class CombineResultsMethod {
  /** @internal */
  private _method: string;
  /** @internal */
  private _kwargs: Record<string, unknown>;

  constructor(method: string, kwargs: Record<string, unknown> = {}) {
    this._method = method;
    this._kwargs = kwargs;
  }

  args(): unknown[] {
    const result: unknown[] = [
      "COMBINE",
      this._method,
      String(Object.keys(this._kwargs).length * 2),
    ];
    for (const [key, value] of Object.entries(this._kwargs)) {
      result.push(key.replace(/([a-z\d])([A-Z])/g, "$1_$2").toUpperCase(), rbObjAsString(value));
    }
    return result;
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  static rrf({
    window = null,
    constant = null,
    ...rest
  }: { window?: number | null; constant?: number | null } = {}): CombineResultsMethod {
    rbGetKwargs(rest, []);
    const kwargs: Record<string, unknown> = {};
    if (window != null) kwargs.window = window;
    if (constant != null) kwargs.constant = constant;
    return new this(CombinationMethods.RRF, kwargs);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  static linear({
    alpha = null,
    beta = null,
    ...rest
  }: { alpha?: number | null; beta?: number | null } = {}): CombineResultsMethod {
    rbGetKwargs(rest, []);
    const kwargs: Record<string, unknown> = {};
    if (alpha != null) kwargs.alpha = alpha;
    if (beta != null) kwargs.beta = beta;
    return new this(CombinationMethods.LINEAR, kwargs);
  }
}

export class HybridFilter {
  readonly args: unknown[];

  constructor(conditions: string) {
    this.args = ["FILTER", conditions];
  }
}

export class HybridPostProcessingConfig {
  /** @internal */
  private _loadStatements: unknown[];
  /** @internal */
  private _applyStatements: unknown[];
  /** @internal */
  private _groupbyStatements: unknown[];
  /** @internal */
  private _sortbyFields: SortbyField[];
  /** @internal */
  private _filter: HybridFilter | null;
  /** @internal */
  private _limit: { offset: number; num: number } | null;

  constructor() {
    this._loadStatements = [];
    this._applyStatements = [];
    this._groupbyStatements = [];
    this._sortbyFields = [];
    this._filter = null;
    this._limit = null;
  }

  load(...fields: string[]): this {
    if (fields.length !== 0) {
      const fieldsStr = fields.join(" ");
      const fieldsList = stringSplit(fieldsStr, " ");
      this._loadStatements.push("LOAD", fieldsList.length, ...fieldsList);
    }
    return this;
  }

  groupBy(fields: unknown, ...reducers: Reducers[]): this {
    const ret: unknown[] = ["GROUPBY", String(rbFArray(fields).length), ...rbFArray(fields)];
    for (const reducer of reducers) {
      ret.push("REDUCE", reducer.name, String(reducer.args.length));
      ret.push(...reducer.args);
      if (reducer.aliasName != null) ret.push("AS", reducer.aliasName);
    }
    this._groupbyStatements.push(...ret);
    return this;
  }

  apply(kwexpr: Record<string, string> = {}): this {
    const applyArgs: unknown[] = [];
    for (const [aliasName, expr] of Object.entries(kwexpr)) {
      const ret: unknown[] = ["APPLY", expr];
      if (aliasName != null) ret.push("AS", aliasName);
      applyArgs.push(...ret);
    }
    this._applyStatements.push(...applyArgs);
    return this;
  }

  sortBy(...sortbyFields: SortbyField[]): this {
    this._sortbyFields = sortbyFields;
    return this;
  }

  filter(flt: HybridFilter): this {
    this._filter = flt;
    return this;
  }

  limit(offset: number, num: number): this {
    this._limit = { offset, num };
    return this;
  }

  buildArgs(): unknown[] {
    const args: unknown[] = [];
    if (this._loadStatements.length > 0) args.push(...this._loadStatements);
    if (this._groupbyStatements.length > 0) args.push(...this._groupbyStatements);
    if (this._applyStatements.length > 0) args.push(...this._applyStatements);
    if (this._sortbyFields.length > 0) {
      const sortbyArgs: unknown[] = [];
      for (const f of this._sortbyFields) {
        sortbyArgs.push(...f.args);
      }
      args.push("SORTBY", sortbyArgs.length, ...sortbyArgs);
    }
    if (this._filter) args.push(...this._filter.args);
    if (this._limit) args.push("LIMIT", this._limit.offset, this._limit.num);
    return args;
  }
}

export class HybridCursorQuery {
  /** @internal */
  private _count: number;
  /** @internal */
  private _maxIdle: number;

  constructor({ count = 0, maxIdle = 0, ...rest }: { count?: number; maxIdle?: number } = {}) {
    rbGetKwargs(rest, []);
    this._count = count;
    this._maxIdle = maxIdle;
  }

  buildArgs(): unknown[] {
    const args: unknown[] = ["WITHCURSOR"];
    if (this._count > 0) args.push("COUNT", String(this._count));
    if (this._maxIdle > 0) args.push("MAXIDLE", String(this._maxIdle));
    return args;
  }
}

export class SortbyField {
  readonly args: unknown[];

  constructor(field: string, { asc = true, ...rest }: { asc?: boolean } = {}) {
    rbGetKwargs(rest, []);
    this.args = [field, asc ? "ASC" : "DESC"];
  }
}
