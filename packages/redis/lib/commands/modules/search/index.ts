import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { rbCNumeric } from "@blazetrails/ruby-compat/numeric-class";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { isCasecmp } from "@blazetrails/ruby-compat/string/case-mapping";
import { deletePrefix } from "@blazetrails/ruby-compat/string/method-table";
import type { CommandHost } from "../../../commands.js";
import { CommandError } from "../../../errors.js";
import type { AggregateRequest, Cursor } from "./aggregation.js";
import { type Field, NumericField } from "./field.js";
import type {
  CombineResultsMethod,
  HybridCursorQuery,
  HybridPostProcessingConfig,
  HybridQuery,
} from "./hybrid.js";
import { IndexDefinition, IndexType } from "./index-definition.js";
import type { CreateOptions, SearchOptions } from "./miscellaneous.js";
import { type HighlightOptions, Query, type SummarizeOptions } from "./query.js";
import { type AggregateResult, Document, type HybridResult, SearchResult } from "./result.js";
import { Schema } from "./schema.js";

/** @noRailsEquivalent PERMANENT */
export type SpellcheckOptions = {
  distance?: number | null;
  include?: string | null;
  exclude?: string | null;
};

/** @noRailsEquivalent PERMANENT */
export type HybridSearchOptions = {
  query: HybridQuery;
  combineMethod?: CombineResultsMethod | null;
  postProcessing?: HybridPostProcessingConfig | null;
  paramsSubstitution?: Record<string, unknown> | null;
  timeout?: number | null;
  cursor?: HybridCursorQuery | null;
};

/** @noRailsEquivalent PERMANENT */
export interface IndexHost extends CommandHost {
  hset(key: string, ...attrs: unknown[]): Promise<number>;
  jsonSet(key: string, path: string, value: unknown): Promise<unknown>;
  ftCreate(
    indexName: string,
    schema: Schema,
    storageType: string | null,
    options: CreateOptions,
  ): Promise<string>;
  ftSearch(indexName: string, query: string, options: SearchOptions): Promise<SearchResult | null>;
  ftInfo(indexName: string): Promise<Record<string, unknown> | null>;
  ftDropindex(indexName: string, options: { deleteDocuments?: boolean }): Promise<string>;
  ftAggregate(
    indexName: string,
    query: string | AggregateRequest | Cursor,
    ...args: unknown[]
  ): Promise<AggregateResult | null>;
  ftHybridSearch(indexName: string, options: HybridSearchOptions): Promise<HybridResult | null>;
  ftExplain(indexName: string, query: string): Promise<unknown>;
  ftAlter(indexName: string, fieldOrArgs: Field | unknown[]): Promise<string>;
  ftSpellcheck(
    indexName: string,
    query: string,
    options: SpellcheckOptions,
  ): Promise<Record<string, { suggestion: string; score: unknown }[]> | null>;
  ftSynupdate(indexName: string, groupId: string, ...terms: unknown[]): Promise<string>;
  ftSyndump(indexName: string): Promise<Record<string, string[]> | null>;
  ftTagvals(indexName: string, fieldName: string): Promise<string[]>;
  ftProfile(indexName: string, ...args: unknown[]): Promise<unknown>;
}

/** @noRailsEquivalent PERMANENT */
export type IndexSearchOptions = {
  queryParams?: Record<string, unknown> | unknown[] | null;
  params?: Record<string, unknown> | unknown[] | null;
  dialect?: number | null;
  nocontent?: boolean | null;
  verbatim?: boolean | null;
  noStopwords?: boolean | null;
  withScores?: boolean | null;
  withPayloads?: boolean | null;
  slop?: number | null;
  inOrder?: boolean | null;
  language?: string | null;
  returnFields?: string[] | null;
  summarize?: SummarizeOptions | null;
  highlight?: HighlightOptions | null;
  sortBy?: string | null;
  asc?: boolean | null;
  scorer?: string | null;
  explainScore?: boolean | null;
};

export class Index {
  readonly name: string;
  readonly prefix: string | null;
  /** @internal */
  private _redis: IndexHost;
  /** @internal */
  private _schema: Schema;
  /** @internal */
  private _storageType: string;
  /** @internal */
  _stopwords: string[] | null;

  constructor(
    redis: IndexHost,
    name: string,
    schema: Schema,
    storageType: string,
    {
      prefix = null,
      stopwords = null,
      ...rest
    }: { prefix?: string | null; stopwords?: string[] | null } = {},
  ) {
    rbGetKwargs(rest, []);
    this._redis = redis;
    this.name = name;
    this.prefix = prefix;
    this._schema = schema;
    this._storageType = storageType;
    this._stopwords = stopwords;
  }

  static async create(
    redis: IndexHost,
    name: string,
    schema: Schema,
    storageType: string,
    { prefix = null, stopwords = null, skipInitialScan = false, ...options }: CreateOptions = {},
  ): Promise<Index> {
    if (!(schema instanceof Schema)) throw new ArgumentError("Invalid schema");

    await redis.ftCreate(name, schema, storageType, {
      prefix,
      stopwords,
      skipInitialScan,
      ...options,
    });
    return new this(
      redis,
      name,
      schema,
      this.resolveStorageType(storageType, options.definition ?? null),
      { prefix: this.keyPrefix(prefix, options.definition ?? null), stopwords },
    );
  }

  static keyPrefix(prefix: string | null, definition: IndexDefinition | null): string | null {
    if (definition instanceof IndexDefinition && definition.prefixes.length === 1) {
      return definition.prefixes[0] as string;
    } else if (prefix != null) {
      return `${prefix}:`;
    }
    return null;
  }

  /** @missingRailsArgs casecmp? — PERMANENT */
  static resolveStorageType(
    storageType: string | null,
    definition: IndexDefinition | null,
  ): string {
    const type = definition?.indexType ?? storageType;
    return isCasecmp(rbObjAsString(type), IndexType.JSON) ? IndexType.JSON : IndexType.HASH;
  }

  async add(docId: string, fields: Record<string, unknown> = {}): Promise<unknown> {
    const key = this.prefix != null ? `${this.prefix}${docId}` : docId;

    for (const [fieldName, value] of Object.entries(fields)) {
      const field = this._schema.field(fieldName);
      if (field instanceof NumericField && !rbObjIsKindOf(value, rbCNumeric)) {
        throw new CommandError(
          `Invalid value for numeric field '${fieldName}': ${rbObjAsString(value)}`,
        );
      }
    }

    try {
      return this.isJson()
        ? await this._redis.jsonSet(key, "$", fields)
        : await this._redis.hset(key, fields);
    } catch (error) {
      if (!(error instanceof CommandError)) throw error;
      throw new CommandError(`Error adding document: ${error.message}`);
    }
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm rbGetKwargs — PERMANENT
   */
  async search(
    query: string | Query | IndexSearchOptions | ((this: Query) => unknown) | null = null,
    options: IndexSearchOptions | ((this: Query) => unknown) = {},
    block: ((this: Query) => unknown) | null = null,
  ): Promise<SearchResult | null> {
    if (typeof query === "function") {
      block = query;
      query = null;
    } else if (rbObjIsKindOf(query, Hash)) {
      if (typeof options === "function") block = options;
      options = query as IndexSearchOptions;
      query = null;
    }
    if (typeof options === "function") {
      block = options;
      options = {};
    }
    const {
      queryParams = null,
      params = null,
      dialect = null,
      nocontent = null,
      verbatim = null,
      noStopwords = null,
      withScores = null,
      withPayloads = null,
      slop = null,
      inOrder = null,
      language = null,
      summarize = null,
      highlight = null,
      sortBy = null,
      asc = null,
      scorer = null,
      explainScore = null,
      ...rest
    } = options;
    const { returnFields: _returnFields = null, ...unknownOptions } = rest;
    let returnFields = _returnFields;
    rbGetKwargs(unknownOptions, []);
    if (block) {
      query = Query.build(block);
    } else if (typeof query === "string") {
      query = new Query(query);
    }

    if (!(query instanceof Query)) throw new ArgumentError("Invalid query");

    const queryString = query.toRedisArgs()[0] as string;

    const sortOrder = asc === false ? "DESC" : "ASC";
    const sortby =
      sortBy != null ? ([sortBy, sortOrder] as [string, string]) : query.options.sortby;
    let limitIds = query.limitIdsValue();
    if (limitIds && this.prefix != null) {
      limitIds = limitIds.map((id) =>
        rbObjAsString(id).startsWith(this.prefix!) ? id : `${this.prefix}${rbObjAsString(id)}`,
      );
    }

    if (Array.isArray(returnFields) && returnFields.length === 0) returnFields = null;

    const pick = <T>(callValue: T | null, queryValue: T | null | undefined): T | null =>
      callValue == null ? (queryValue ?? null) : callValue;

    const searchOptions = {
      filter: query.filters,
      geoFilter: query.geoFilters,
      limitIds,
      limit: query.options.limit,
      sortby,
      dialect: pick(dialect, query.options.dialect),
      return: pick(returnFields, query.returnFields),
      decodeFields: query.returnFieldsDecode,
      highlight: pick(highlight, query.highlightOptions),
      summarize: pick(summarize, query.summarizeOptions),
      verbatim: pick(verbatim, query.verbatimValue()),
      noStopwords: pick(noStopwords, query.noStopwordsValue()),
      noContent: pick(nocontent, query.noContentValue()),
      withScores: pick(withScores, query.options.withscores),
      scorer: pick(scorer, query.options.scorer),
      explainScore: pick(explainScore, query.options.explainscore),
      language: pick(language, query.languageValue()),
      withPayloads: pick(withPayloads, query.withPayloadsValue()),
      slop: pick(slop, query.slopValue()),
      inOrder: pick(inOrder, query.inOrderValue()),
      timeout: query.timeoutValue(),
      limitFields: query.limitFieldsValue(),
      expander: query.expanderValue(),
      params: null as Record<string, unknown> | unknown[] | null,
    };
    const substitutions = queryParams ?? params;
    if (substitutions != null) searchOptions.params = substitutions;

    const result = await this._redis.ftSearch(this.name, queryString, searchOptions);

    if (this.prefix != null && result instanceof SearchResult) {
      result.documents.forEach((doc, i) => {
        if (!(typeof doc.id === "string" && doc.id.startsWith(this.prefix!))) return;

        result.documents[i] = new Document(deletePrefix(doc.id, this.prefix), {
          attributes: doc.attributes,
          score: doc.score,
          payload: doc.payload,
        });
      });
    }

    return result;
  }

  info(): Promise<Record<string, unknown> | null> {
    return this._redis.ftInfo(this.name);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  drop({ deleteDocuments = false, ...rest }: { deleteDocuments?: boolean } = {}): Promise<string> {
    rbGetKwargs(rest, []);
    return this._redis.ftDropindex(this.name, { deleteDocuments });
  }

  aggregate(
    query: string | AggregateRequest | Cursor,
    ...args: unknown[]
  ): Promise<AggregateResult | null> {
    return this._redis.ftAggregate(this.name, query, ...args);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  hybridSearch(
    {
      query,
      combineMethod = null,
      postProcessing = null,
      paramsSubstitution = null,
      timeout = null,
      cursor = null,
      ...rest
    }: HybridSearchOptions = {} as HybridSearchOptions,
  ): Promise<HybridResult | null> {
    rbGetKwargs({ query, ...rest }, ["query"], 1);
    return this._redis.ftHybridSearch(this.name, {
      query,
      combineMethod,
      postProcessing,
      paramsSubstitution,
      timeout,
      cursor,
    });
  }

  explain(query: string): Promise<unknown> {
    return this._redis.ftExplain(this.name, query);
  }

  alter(fieldOrArgs: Field | unknown[]): Promise<string> {
    return this._redis.ftAlter(this.name, fieldOrArgs);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  spellcheck(
    query: string,
    { distance = null, include = null, exclude = null, ...rest }: SpellcheckOptions = {},
  ): Promise<Record<string, { suggestion: string; score: unknown }[]> | null> {
    rbGetKwargs(rest, []);
    return this._redis.ftSpellcheck(this.name, query, { distance, include, exclude });
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  synupdate(groupId: string, ...terms: unknown[]): Promise<string> {
    const { skipInitialScan = false, ...rest } = (
      rbObjIsKindOf(terms.at(-1), Hash) ? terms.pop() : {}
    ) as { skipInitialScan?: boolean };
    rbGetKwargs(rest, []);
    return this._redis.ftSynupdate(this.name, groupId, ...terms, { skipInitialScan });
  }

  syndump(): Promise<Record<string, string[]> | null> {
    return this._redis.ftSyndump(this.name);
  }

  tagvals(fieldName: string): Promise<string[]> {
    return this._redis.ftTagvals(this.name, fieldName);
  }

  profile(...args: unknown[]): Promise<unknown> {
    return this._redis.ftProfile(this.name, ...args);
  }

  /**
   * @internal
   * @missingRailsArgs casecmp? — PERMANENT
   */
  private isJson(): boolean | null {
    return isCasecmp(rbObjAsString(this._storageType), IndexType.JSON);
  }
}
