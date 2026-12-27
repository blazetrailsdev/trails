import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { eachSlice, Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { include, type Included, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { rbIntegerTypeP } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { TypeError } from "@blazetrails/ruby-compat/type-error";

type Row = Record<string, unknown>;

export class Document {
  readonly id: string;
  readonly score: unknown;
  readonly payload: unknown;
  readonly attributes: Row;

  constructor(
    id: string,
    {
      attributes = {},
      score = null,
      payload = null,
      ...rest
    }: { attributes?: Row; score?: unknown; payload?: unknown } = {},
  ) {
    rbGetKwargs(rest, []);
    this.id = id;
    this.attributes = attributes;
    this.score = score;
    this.payload = payload;
  }

  /** @noRailsEquivalent PERMANENT */
  get(key: string): unknown {
    return Object.hasOwn(this.attributes, key) ? this.attributes[key] : null;
  }

  isKey(key: string): boolean {
    return Object.hasOwn(this.attributes, key);
  }

  toH(): Row {
    return { ...this.attributes, id: this.id };
  }

  equals(other: unknown): boolean {
    return (
      other instanceof Document &&
      rbEqual(this.id, other.id) &&
      rbEqual(this.attributes, other.attributes) &&
      rbEqual(this.score, other.score) &&
      rbEqual(this.payload, other.payload)
    );
  }

  eql(other: unknown): boolean {
    return this.equals(other);
  }

  hash(): number {
    return rbHash([this.id, this.attributes, this.score, this.payload]);
  }
}

export interface SearchResult extends Included<typeof Enumerable>, Iterable<Document> {}

export class SearchResult {
  readonly total: number;
  readonly documents: Document[];
  readonly warnings: string[];

  constructor(
    total: number,
    documents: Document[],
    { warnings = [], ...rest }: { warnings?: string[] } = {},
  ) {
    rbGetKwargs(rest, []);
    this.total = total;
    this.documents = documents;
    this.warnings = warnings;
  }

  each(block: (document: Document) => unknown): Document[] {
    this.documents.forEach((document) => block(document));
    return this.documents;
  }

  /** @noRailsEquivalent PERMANENT */
  get(index: number): Document | null {
    return this.documents.at(index) ?? null;
  }

  get size(): number {
    return this.documents.length;
  }

  get length(): number {
    return this.size;
  }

  isEmpty(): boolean {
    return this.documents.length === 0;
  }
}

include(SearchResult, Enumerable);

export interface AggregateResult extends Included<typeof Enumerable>, Iterable<Row> {}

export class AggregateResult {
  readonly rows: Row[];
  readonly cursor: number | bigint | null;

  constructor(rows: Row[], { cursor = null, ...rest }: { cursor?: number | bigint | null } = {}) {
    rbGetKwargs(rest, []);
    this.rows = rows;
    this.cursor = cursor;
  }

  each(block: (row: Row) => unknown): Row[] {
    this.rows.forEach((row) => block(row));
    return this.rows;
  }

  /** @noRailsEquivalent PERMANENT */
  get(index: number): Row | null {
    return this.rows.at(index) ?? null;
  }

  get size(): number {
    return this.rows.length;
  }

  get length(): number {
    return this.size;
  }

  isEmpty(): boolean {
    return this.rows.length === 0;
  }
}

include(AggregateResult, Enumerable);

export interface HybridResult extends Included<typeof Enumerable>, Iterable<Row> {}

export class HybridResult {
  readonly rows: Row[];
  readonly total: number | null;
  readonly warnings: string[];
  readonly executionTime: unknown;
  readonly searchCursor: number | bigint | null;
  readonly vsimCursor: number | bigint | null;

  constructor({
    rows = [],
    total = null,
    warnings = [],
    executionTime = null,
    searchCursor = null,
    vsimCursor = null,
    ...rest
  }: {
    rows?: Row[];
    total?: number | null;
    warnings?: string[];
    executionTime?: unknown;
    searchCursor?: number | bigint | null;
    vsimCursor?: number | bigint | null;
  } = {}) {
    rbGetKwargs(rest, []);
    this.rows = rows;
    this.total = total;
    this.warnings = warnings;
    this.executionTime = executionTime;
    this.searchCursor = searchCursor;
    this.vsimCursor = vsimCursor;
  }

  each(block: (row: Row) => unknown): Row[] {
    this.rows.forEach((row) => block(row));
    return this.rows;
  }

  /** @noRailsEquivalent PERMANENT */
  get(index: number): Row | null {
    return this.rows.at(index) ?? null;
  }

  get size(): number {
    return this.rows.length;
  }

  get length(): number {
    return this.size;
  }

  isEmpty(): boolean {
    return this.rows.length === 0;
  }

  isCursor(): boolean {
    return this.searchCursor != null || this.vsimCursor != null;
  }
}

include(HybridResult, Enumerable);

export const ResultParser = {
  /** @inventedArm rbGetKwargs — PERMANENT */
  search(
    reply: unknown,
    {
      withScores = false,
      withPayloads = false,
      noContent = false,
      decodeFields = {},
      ...rest
    }: {
      withScores?: boolean;
      withPayloads?: boolean;
      noContent?: boolean;
      decodeFields?: Record<string, boolean>;
    } = {},
  ): SearchResult | null {
    rbGetKwargs(rest, []);
    if (reply == null) return null;

    if (rbObjIsKindOf(reply, Hash)) {
      return ResultParser.searchResp3(reply as unknown as Row, decodeFields);
    } else {
      return ResultParser.searchResp2(
        reply as unknown[],
        withScores,
        withPayloads,
        noContent,
        decodeFields,
      );
    }
  },

  searchResp2(
    reply: unknown[],
    withScores: boolean,
    withPayloads: boolean,
    noContent: boolean,
    decodeFields: Record<string, boolean>,
  ): SearchResult {
    const total = reply[0] as number;
    const documents: Document[] = [];
    let index = 1;

    while (index < reply.length) {
      const id = reply[index] as string;
      index += 1;

      let score: unknown = null;
      if (withScores) {
        score = ResultParser.normalizeScore(reply[index]);
        index += 1;
      }

      let payload: unknown = null;
      if (withPayloads) {
        payload = reply[index];
        index += 1;
      }

      let attributes: Row = {};
      if (!noContent) {
        attributes = ResultParser.hashifyFields(reply[index], decodeFields);
        index += 1;
      }

      documents.push(new Document(id, { attributes, score, payload }));
    }

    return new SearchResult(total, documents);
  },

  searchResp3(reply: Row, decodeFields: Record<string, boolean>): SearchResult {
    const documents = ((reply["results"] ?? []) as Row[]).map((row) => {
      const attributes = ResultParser.hashifyFields(row["extra_attributes"], decodeFields);
      return new Document(row["id"] as string, {
        attributes,
        score: ResultParser.normalizeScore(row["score"]),
        payload: row["payload"] ?? null,
      });
    });

    return new SearchResult(reply["total_results"] as number, documents, {
      warnings: (reply["warning"] ?? []) as string[],
    });
  },

  aggregate(reply: unknown): AggregateResult | null {
    if (reply == null) return null;

    let cursor: number | bigint | null = null;
    let body = reply;
    if (
      Array.isArray(reply) &&
      reply.length === 2 &&
      rbIntegerTypeP(reply[1]) &&
      (Array.isArray(reply[0]) || rbObjIsKindOf(reply[0], Hash))
    ) {
      body = reply[0];
      cursor = reply[1];
    }

    const rows = rbObjIsKindOf(body, Hash)
      ? (((body as unknown as Row)["results"] ?? []) as Row[]).map((row) =>
          ResultParser.hashifyFields(row["extra_attributes"] ?? row, {}),
        )
      : (body as unknown[]).slice(1).map((row) => ResultParser.hashifyFields(row, {}));

    return new AggregateResult(
      rows.map((row) => ResultParser.normalizeAggregateRow(row)),
      { cursor },
    );
  },

  normalizeAggregateRow(row: Row): Row {
    return Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        Array.isArray(value) &&
        value.length !== 0 &&
        value.every((e) => Array.isArray(e) || rbObjIsKindOf(e, Hash))
          ? value.map((entry) => ResultParser.hashifyFields(entry, {}))
          : value,
      ]),
    );
  },

  hybrid(reply: unknown): HybridResult | null {
    if (reply == null) return null;

    const map = (
      rbObjIsKindOf(reply, Hash) ? reply : Object.fromEntries(eachSlice(reply as unknown[], 2))
    ) as Row;

    if ("SEARCH" in map || "VSIM" in map) {
      return new HybridResult({
        warnings: (map["warnings"] ?? []) as string[],
        searchCursor: (map["SEARCH"] ?? null) as number | bigint | null,
        vsimCursor: (map["VSIM"] ?? null) as number | bigint | null,
      });
    }

    const rows = rbFArray(map["results"]).map((row) => ResultParser.hashifyFields(row, {}));
    return new HybridResult({
      rows,
      total: (map["total_results"] ?? null) as number | null,
      warnings: (map["warnings"] ?? []) as string[],
      executionTime: map["execution_time"] ?? null,
    });
  },

  hashifyInfo(reply: unknown): Row | null {
    if (reply == null) return null;
    if (rbObjIsKindOf(reply, Hash)) return reply as unknown as Row;

    return Object.fromEntries(eachSlice(reply as unknown[], 2));
  },

  configGet(reply: unknown): Row | null {
    if (reply == null) return null;
    if (rbObjIsKindOf(reply, Hash)) return reply as unknown as Row;

    return Object.fromEntries(reply as [string, unknown][]);
  },

  syndump(reply: unknown): Record<string, string[]> | null {
    if (reply == null) return null;
    if (rbObjIsKindOf(reply, Hash)) return reply as unknown as Record<string, string[]>;

    return Object.fromEntries(eachSlice(reply as unknown[], 2));
  },

  spellcheck(reply: unknown): Record<string, { suggestion: string; score: unknown }[]> | null {
    if (reply == null) return null;

    if (rbObjIsKindOf(reply, Hash)) {
      const results = ((reply as unknown as Row)["results"] ?? {}) as Record<
        string,
        Record<string, unknown>[]
      >;
      return Object.fromEntries(
        Object.entries(results).map(([term, suggestions]) => [
          term,
          suggestions.flatMap((entry) =>
            Object.entries(entry).map(([suggestion, score]) => ({ suggestion, score })),
          ),
        ]),
      );
    }

    return Object.fromEntries(
      (reply as [string, string, [unknown, string][]][])
        .filter((entry) => entry[0] === "TERM")
        .map((entry) => [entry[1], entry[2].map(([score, suggestion]) => ({ suggestion, score }))]),
    );
  },

  normalizeScore(score: unknown): unknown {
    try {
      if (score == null) return null;
      else if (Array.isArray(score)) {
        return [ResultParser.normalizeScore(score[0]), ...score.slice(1)];
      } else return kernelFloat(score);
    } catch (error) {
      if (!(error instanceof ArgumentError || error instanceof TypeError)) throw error;
      return score;
    }
  },

  hashifyFields(fields: unknown, decodeFields: Record<string, boolean>): Row {
    if (fields == null) return {};

    const decode = decodeFields;
    const pairs = (
      rbObjIsKindOf(fields, Hash) ? Object.entries(fields) : [...eachSlice(fields as unknown[], 2)]
    ) as [string, unknown][];

    return Object.fromEntries(
      pairs.map(([name, value]) => {
        const key = rbObjAsString(name);
        return [
          name,
          Object.hasOwn(decode, key) && decode[key] ? ResultParser.decodeValue(value) : value,
        ];
      }),
    );
  },

  decodeValue(value: unknown): unknown {
    if (typeof value !== "string") return value;

    try {
      return JSON.parse(value);
    } catch (error) {
      if (!(error instanceof JSON.ParserError)) throw error;
      return value;
    }
  },
};
