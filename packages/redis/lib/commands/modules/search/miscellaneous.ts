import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { CommandHost, Key } from "../../../commands.js";
import { CommandError } from "../../../errors.js";
import { AggregateRequest, Asc, Cursor, Desc, Reducers } from "./aggregation.js";
import { DEFAULT_DIALECT } from "./dialect.js";
import {
  Field,
  GeoField,
  GeoShapeField,
  NumericField,
  TagField,
  TextField,
  VectorField,
} from "./field.js";
import {
  CombinationMethods,
  CombineResultsMethod,
  HybridCursorQuery,
  HybridFilter,
  HybridPostProcessingConfig,
  HybridQuery,
  HybridSearchQuery,
  HybridVsimQuery,
  SortbyField,
  VectorSearchMethods,
} from "./hybrid.js";
import { IndexDefinition, IndexType } from "./index-definition.js";
import {
  type HybridSearchOptions,
  Index,
  type IndexHost,
  type SpellcheckOptions,
} from "./index.js";
import {
  type HighlightOptions,
  Predicate,
  PredicateCollection,
  Query,
  RangePredicate,
  type SummarizeOptions,
  TagEqualityPredicate,
  TextMatchPredicate,
} from "./query.js";
import { AggregateResult, Document, HybridResult, ResultParser, SearchResult } from "./result.js";
import { Schema, SchemaDefinition, VectorFieldDefinition } from "./schema.js";

/** @noRailsEquivalent PERMANENT */
export type CreateOptions = {
  prefix?: string | null;
  stopwords?: string[] | null;
  maxTextFields?: boolean;
  skipInitialScan?: boolean;
  definition?: IndexDefinition | null;
  temporary?: number | null;
  noTermOffsets?: boolean;
  noHighlight?: boolean;
  noFieldFlags?: boolean;
  noTermFrequencies?: boolean;
};

/** @noRailsEquivalent PERMANENT */
export type SearchOptions = {
  noContent?: boolean | null;
  verbatim?: boolean | null;
  noStopwords?: boolean | null;
  withScores?: boolean | null;
  explainScore?: boolean | null;
  withPayloads?: boolean | null;
  scorer?: string | null;
  language?: string | null;
  slop?: number | null;
  inOrder?: boolean | null;
  timeout?: number | null;
  expander?: string | null;
  limitFields?: unknown[] | null;
  limit?: [number, number] | null;
  sortby?: [string, string] | null;
  sortBy?: string | null;
  asc?: boolean | null;
  filter?: [string, unknown, unknown][] | null;
  geoFilter?: [string, number, number, number, string][] | null;
  limitIds?: unknown[] | null;
  return?: unknown[] | null;
  summarize?: SummarizeOptions | null;
  highlight?: HighlightOptions | null;
  params?: Record<string, unknown> | unknown[] | null;
  dialect?: number | null;
  decodeFields?: Record<string, boolean> | null;
};

export const Search = {
  AggregateRequest,
  AggregateResult,
  Asc,
  /** @noRailsEquivalent PERMANENT */
  CombinationMethods,
  CombineResultsMethod,
  Cursor,
  /** @noRailsEquivalent PERMANENT */
  DEFAULT_DIALECT,
  Desc,
  Document,
  Field,
  GeoField,
  GeoShapeField,
  HybridCursorQuery,
  HybridFilter,
  HybridPostProcessingConfig,
  HybridQuery,
  HybridResult,
  HybridSearchQuery,
  HybridVsimQuery,
  Index,
  IndexDefinition,
  /** @noRailsEquivalent PERMANENT */
  IndexType,
  NumericField,
  Predicate,
  PredicateCollection,
  Query,
  RangePredicate,
  Reducers,
  ResultParser,
  Schema,
  SchemaDefinition,
  SearchResult,
  SortbyField,
  TagEqualityPredicate,
  TagField,
  TextField,
  TextMatchPredicate,
  VectorField,
  VectorFieldDefinition,
  /** @noRailsEquivalent PERMANENT */
  VectorSearchMethods,

  /** @inventedArm if — PERMANENT */
  ftCreate(
    this: CommandHost,
    indexName: string,
    schema: Schema,
    storageType: string | CreateOptions | null = null,
    options: CreateOptions = {},
  ): Promise<string> {
    if (rbObjIsKindOf(storageType, Hash)) {
      options = storageType as CreateOptions;
      storageType = null;
    }
    const {
      prefix = null,
      stopwords = null,
      maxTextFields = false,
      skipInitialScan = false,
      definition = null,
      temporary = null,
      noTermOffsets = false,
      noHighlight = false,
      noFieldFlags = false,
      noTermFrequencies = false,
    } = options;
    if (!(schema instanceof Schema)) throw new ArgumentError("schema must be a Schema object");

    const args: unknown[] = [indexName];

    if (definition) {
      if (definition.indexType == null && storageType != null) {
        args.push("ON", rbObjAsString(storageType).toUpperCase());
      }
      args.push(...definition.args);
    } else {
      if (storageType != null) args.push("ON", rbObjAsString(storageType).toUpperCase());
      if (prefix != null) args.push("PREFIX", 1, `${prefix}:`);
    }

    if (maxTextFields) args.push("MAXTEXTFIELDS");

    if (temporary != null) {
      args.push("TEMPORARY");
      args.push(temporary);
    }

    if (noTermOffsets) args.push("NOOFFSETS");
    if (noHighlight) args.push("NOHL");
    if (noFieldFlags) args.push("NOFIELDS");
    if (noTermFrequencies) args.push("NOFREQS");
    if (skipInitialScan) args.push("SKIPINITIALSCAN");

    if (stopwords) {
      args.push("STOPWORDS", stopwords.length);
      for (const stopword of stopwords) {
        args.push(stopword);
      }
    }

    args.push("SCHEMA");
    for (const field of schema.fields) {
      args.push(...field.toArgs());
    }

    return this.sendCommand(["FT.CREATE", ...args]);
  },

  async createIndex(
    this: IndexHost,
    name: string,
    schema: Schema,
    {
      storageType = "hash",
      prefix = null,
      stopwords = null,
      maxTextFields = false,
      skipInitialScan = false,
      definition = null,
      ...options
    }: CreateOptions & { storageType?: string } = {},
  ): Promise<Index> {
    if (!(schema instanceof Schema)) throw new CommandError("schema must be a Schema object");

    try {
      return await Index.create(this, name, schema, storageType, {
        prefix,
        stopwords,
        maxTextFields,
        skipInitialScan,
        definition,
        ...options,
      });
    } catch (e) {
      if (!(e instanceof ArgumentError)) throw e;
      throw new CommandError(e.message);
    }
  },

  ftSearch(
    this: CommandHost,
    indexName: string,
    query: string,
    options: SearchOptions = {},
  ): Promise<SearchResult | null> {
    const args: unknown[] = [indexName, query];

    if (options.noContent) args.push("NOCONTENT");
    if (options.verbatim) args.push("VERBATIM");
    if (options.noStopwords) args.push("NOSTOPWORDS");
    if (options.withScores || options.explainScore) args.push("WITHSCORES");
    if (options.withPayloads) args.push("WITHPAYLOADS");
    if (options.scorer != null) args.push("SCORER", options.scorer);
    if (options.explainScore) args.push("EXPLAINSCORE");
    if (options.language != null) args.push("LANGUAGE", options.language);
    if (options.slop != null) args.push("SLOP", options.slop);
    if (options.inOrder) args.push("INORDER");
    if (options.timeout != null) args.push("TIMEOUT", options.timeout);
    if (options.expander != null) args.push("EXPANDER", options.expander);
    if (options.limitFields && options.limitFields.length !== 0) {
      args.push("INFIELDS", options.limitFields.length);
      args.push(...options.limitFields.map(rbObjAsString));
    }
    if (options.limit) args.push("LIMIT", options.limit[0], options.limit[1]);

    if (options.sortby) {
      args.push("SORTBY", options.sortby[0], options.sortby[1]);
    } else if (options.sortBy != null) {
      const direction = options.asc === false ? "DESC" : "ASC";
      args.push("SORTBY", options.sortBy, direction);
    }

    for (const [field, min, max] of options.filter ?? []) {
      args.push("FILTER", field, min, max);
    }

    for (const [field, lon, lat, radius, unit] of options.geoFilter ?? []) {
      args.push("GEOFILTER", field, lon, lat, radius, unit);
    }

    if (options.limitIds && options.limitIds.length !== 0) {
      args.push("INKEYS", options.limitIds.length);
      args.push(...options.limitIds);
    }

    if (options.return && options.return.length !== 0) {
      args.push("RETURN", options.return.length);
      args.push(...options.return);
    }

    if (options.summarize) {
      args.push("SUMMARIZE");
      if (options.summarize.fields?.some((field) => field != null && field !== false)) {
        args.push("FIELDS", options.summarize.fields.length);
        args.push(...options.summarize.fields.map(rbObjAsString));
      }
      if (options.summarize.frags != null) args.push("FRAGS", options.summarize.frags);
      if (options.summarize.len != null) args.push("LEN", options.summarize.len);
      if (options.summarize.separator != null) args.push("SEPARATOR", options.summarize.separator);
    }

    if (options.highlight) {
      args.push("HIGHLIGHT");
      if (options.highlight.fields?.some((field) => field != null && field !== false)) {
        args.push("FIELDS", options.highlight.fields.length);
        args.push(...options.highlight.fields.map(rbObjAsString));
      }
      if (options.highlight.tags) {
        args.push("TAGS", options.highlight.tags[0], options.highlight.tags[1]);
      }
    }

    if (options.params) {
      if (rbObjIsKindOf(options.params, Hash)) {
        args.push("PARAMS", Object.keys(options.params).length * 2);
        for (const [k, v] of Object.entries(options.params)) {
          args.push(k, v);
        }
      } else {
        args.push("PARAMS", (options.params as unknown[]).length);
        args.push(...(options.params as unknown[]));
      }
    }

    const dialect = options.dialect ?? DEFAULT_DIALECT;
    args.push("DIALECT", dialect);

    const withScores = options.withScores || options.explainScore;
    const withPayloads = options.withPayloads;
    const noContent = options.noContent;
    const decodeFields = options.decodeFields ?? {};

    return this.sendCommand(
      ["FT.SEARCH", ...args.flat(Infinity).filter((arg) => arg != null)],
      (reply) =>
        ResultParser.search(reply, {
          withScores: !!withScores,
          withPayloads: !!withPayloads,
          noContent: !!noContent,
          decodeFields,
        }),
    );
  },

  ftInfo(this: CommandHost, indexName: string): Promise<Record<string, unknown> | null> {
    return this.sendCommand(["FT.INFO", indexName], (reply) => ResultParser.hashifyInfo(reply));
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  ftDropindex(
    this: CommandHost,
    indexName: string,
    { deleteDocuments = false, ...rest }: { deleteDocuments?: boolean } = {},
  ): Promise<string> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["FT.DROPINDEX", indexName];
    if (deleteDocuments) args.push("DD");
    return this.sendCommand(args);
  },

  ftAggregate(
    this: CommandHost,
    indexName: string,
    query: string | AggregateRequest | Cursor,
    ...args: unknown[]
  ): Promise<AggregateResult | null> {
    let command: unknown[];
    if (query instanceof AggregateRequest) {
      command = ["FT.AGGREGATE", indexName, ...query.toRedisArgs()];
    } else if (query instanceof Cursor) {
      command = ["FT.CURSOR", "READ", indexName, ...query.buildArgs()];
    } else {
      const base: unknown[] = ["FT.AGGREGATE", indexName, query, ...args];
      if (!args.flat(Infinity).map(rbObjAsString).includes("DIALECT")) {
        base.push("DIALECT", DEFAULT_DIALECT);
      }
      command = base;
    }

    return this.sendCommand(command, (reply) => ResultParser.aggregate(reply));
  },

  ftExplain(this: CommandHost, indexName: string, query: string): Promise<unknown> {
    return this.sendCommand(["FT.EXPLAIN", indexName, query]);
  },

  ftAlter(this: CommandHost, indexName: string, fieldOrArgs: Field | unknown[]): Promise<string> {
    const args: unknown[] = [indexName, "SCHEMA", "ADD"];
    if (rbObjRespondTo(fieldOrArgs, "toArgs")) {
      args.push(...(fieldOrArgs as Field).toArgs());
    } else if (Array.isArray(fieldOrArgs)) {
      args.push(...fieldOrArgs);
    } else {
      throw new ArgumentError("field_or_args must be a Field object or an array");
    }
    return this.sendCommand(["FT.ALTER", ...args]);
  },

  ftCursorRead(
    this: CommandHost,
    indexName: string,
    cursorId: unknown,
  ): Promise<AggregateResult | null> {
    return this.sendCommand(["FT.CURSOR", "READ", indexName, cursorId], (reply) =>
      ResultParser.aggregate(reply),
    );
  },

  ftCursorDel(this: CommandHost, indexName: string, cursorId: unknown): Promise<string> {
    return this.sendCommand(["FT.CURSOR", "DEL", indexName, cursorId]);
  },

  ftProfile(this: CommandHost, indexName: string, ...args: unknown[]): Promise<unknown> {
    return this.sendCommand(["FT.PROFILE", indexName, ...args]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  ftHybridSearch(
    this: CommandHost,
    indexName: string,
    {
      query,
      combineMethod = null,
      postProcessing = null,
      paramsSubstitution = null,
      timeout = null,
      cursor = null,
    }: HybridSearchOptions = {} as HybridSearchOptions,
  ): Promise<HybridResult | null> {
    rbGetKwargs({ query }, ["query"], 1);
    const args: unknown[] = ["FT.HYBRID", indexName];
    args.push(...query.args());
    if (combineMethod) args.push(...combineMethod.args());
    if (postProcessing) args.push(...postProcessing.buildArgs());
    if (paramsSubstitution) {
      args.push("PARAMS", Object.keys(paramsSubstitution).length * 2);
      for (const [key, value] of Object.entries(paramsSubstitution)) {
        args.push(key, value);
      }
    }
    if (timeout != null) args.push("TIMEOUT", timeout);
    if (cursor) args.push(...cursor.buildArgs());
    return this.sendCommand(args, (reply) => ResultParser.hybrid(reply));
  },

  ftSugadd(
    this: CommandHost,
    key: Key,
    string: string,
    score: number,
    options: { incr?: boolean; payload?: string | null } = {},
  ): Promise<number> {
    const args: unknown[] = ["FT.SUGADD", key, string, score];
    if (options.incr) args.push("INCR");
    if (options.payload != null) args.push("PAYLOAD", options.payload);
    return this.sendCommand(args);
  },

  ftSugget(
    this: CommandHost,
    key: Key,
    prefix: string,
    options: {
      fuzzy?: boolean;
      withscores?: boolean;
      withScores?: boolean;
      withpayloads?: boolean;
      withPayloads?: boolean;
      max?: number | null;
    } = {},
  ): Promise<unknown[]> {
    const args: unknown[] = ["FT.SUGGET", key, prefix];
    if (options.fuzzy) args.push("FUZZY");
    if (options.withscores || options.withScores) args.push("WITHSCORES");
    if (options.withpayloads || options.withPayloads) args.push("WITHPAYLOADS");
    if (options.max != null) args.push("MAX", options.max);
    return this.sendCommand(args);
  },

  ftSuglen(this: CommandHost, key: Key): Promise<number> {
    return this.sendCommand(["FT.SUGLEN", key]);
  },

  ftSugdel(this: CommandHost, key: Key, string: string): Promise<number> {
    return this.sendCommand(["FT.SUGDEL", key, string]);
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  ftSpellcheck(
    this: CommandHost,
    indexName: string,
    query: string,
    { distance = null, include = null, exclude = null, ...rest }: SpellcheckOptions = {},
  ): Promise<Record<string, { suggestion: string; score: unknown }[]> | null> {
    rbGetKwargs(rest, []);
    const args: unknown[] = ["FT.SPELLCHECK", indexName, query];
    if (distance != null) args.push("DISTANCE", distance);
    if (include != null) args.push("TERMS", "INCLUDE", include);
    if (exclude != null) args.push("TERMS", "EXCLUDE", exclude);

    return this.sendCommand(args, (reply) => ResultParser.spellcheck(reply));
  },

  /** @inventedArm rbGetKwargs — PERMANENT */
  ftSynupdate(
    this: CommandHost,
    indexName: string,
    groupId: string,
    ...terms: unknown[]
  ): Promise<string> {
    const { skipInitialScan = false, ...rest } = (
      rbObjIsKindOf(terms.at(-1), Hash) ? terms.pop() : {}
    ) as { skipInitialScan?: boolean };
    rbGetKwargs(rest, []);
    const args: unknown[] = [indexName, groupId];
    if (skipInitialScan) args.push("SKIPINITIALSCAN");
    args.push(...terms);
    return this.sendCommand(["FT.SYNUPDATE", ...args]);
  },

  ftSyndump(this: CommandHost, indexName: string): Promise<Record<string, string[]> | null> {
    return this.sendCommand(["FT.SYNDUMP", indexName], (reply) => ResultParser.syndump(reply));
  },

  ftTagvals(this: CommandHost, indexName: string, fieldName: string): Promise<string[]> {
    return this.sendCommand(["FT.TAGVALS", indexName, fieldName]);
  },

  ftAliasadd(this: CommandHost, aliasName: string, indexName: string): Promise<string> {
    return this.sendCommand(["FT.ALIASADD", aliasName, indexName]);
  },

  ftAliasupdate(this: CommandHost, aliasName: string, indexName: string): Promise<string> {
    return this.sendCommand(["FT.ALIASUPDATE", aliasName, indexName]);
  },

  ftAliasdel(this: CommandHost, aliasName: string): Promise<string> {
    return this.sendCommand(["FT.ALIASDEL", aliasName]);
  },

  ftAliaslist(this: CommandHost, indexName: string): Promise<string[]> {
    return this.sendCommand(["FT.ALIASLIST", indexName]);
  },

  ftDictadd(this: CommandHost, dictName: string, ...terms: unknown[]): Promise<number> {
    return this.sendCommand(["FT.DICTADD", dictName, ...terms]);
  },

  ftDictdel(this: CommandHost, dictName: string, ...terms: unknown[]): Promise<number> {
    return this.sendCommand(["FT.DICTDEL", dictName, ...terms]);
  },

  ftDictdump(this: CommandHost, dictName: string): Promise<string[]> {
    return this.sendCommand(["FT.DICTDUMP", dictName]);
  },

  ftConfigSet(this: CommandHost, option: string, value: unknown): Promise<string> {
    return this.sendCommand(["FT.CONFIG", "SET", option, value]);
  },

  ftConfigGet(this: CommandHost, option: string): Promise<Record<string, unknown> | null> {
    return this.sendCommand(["FT.CONFIG", "GET", option], (reply) => ResultParser.configGet(reply));
  },
};
