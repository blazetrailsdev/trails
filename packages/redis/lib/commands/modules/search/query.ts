import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Hash, hashAset } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { rbCNumeric } from "@blazetrails/ruby-compat/numeric-class";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbRegSUnion } from "@blazetrails/ruby-compat/regexp";
import { DEFAULT_DIALECT } from "./dialect.js";
import { NumericField, TagField, TextField } from "./field.js";

/** @noRailsEquivalent PERMANENT */
export type HighlightOptions = { fields?: unknown[] | null; tags?: string[] | null };

/** @noRailsEquivalent PERMANENT */
export type SummarizeOptions = {
  fields?: unknown[] | null;
  separator?: string | null;
  len?: number | null;
  frags?: number | null;
};

/** @noRailsEquivalent PERMANENT */
export type QueryOptions = {
  dialect?: number | null;
  limit?: [number, number];
  sortby?: [string, string];
  withscores?: boolean;
  scorer?: string;
  explainscore?: boolean;
};

export class Query {
  readonly options: QueryOptions;
  returnFieldsDecode: Record<string, boolean>;
  readonly filters: [string, unknown, unknown][];
  geoFilters: [string, number, number, number, string][] | null = null;
  returnFields: string[] | null;
  highlightOptions: HighlightOptions | null;
  summarizeOptions: SummarizeOptions | null;

  /** @internal */
  private _base: string | null;
  /** @internal */
  private _predicateCollection: PredicateCollection[];
  /** @internal */
  private _language: string | null;
  /** @internal */
  private _verbatim: boolean;
  /** @internal */
  private _noStopwords: boolean;
  /** @internal */
  private _withPayloads: boolean;
  /** @internal */
  private _slop: number | null;
  /** @internal */
  private _inOrder: boolean;
  /** @internal */
  private _noContent: boolean;
  /** @internal */
  private _limitIds: unknown[] | null;
  /** @internal */
  private _limitFields: unknown[] | null = null;
  /** @internal */
  private _expander: string | null = null;
  /** @internal */
  private _timeout: number | null = null;

  constructor(base: string | null = null) {
    this._base = base;
    this._predicateCollection = [new PredicateCollection("and")];
    this.filters = [];
    this.options = { dialect: DEFAULT_DIALECT };
    this.returnFields = [];
    this.returnFieldsDecode = {};
    this.summarizeOptions = null;
    this.highlightOptions = null;
    this._language = null;
    this._verbatim = false;
    this._noStopwords = false;
    this._withPayloads = false;
    this._slop = null;
    this._inOrder = false;
    this._noContent = false;
    this._limitIds = null;
  }

  static build(block: (this: Query) => unknown): Query {
    const instance = new this();
    block.call(instance);
    return instance;
  }

  filter(field: string, min: unknown, max: unknown = null): this {
    max ??= min;
    this.filters.push([field, this.coerceFilterBound(min), this.coerceFilterBound(max)]);
    return this;
  }

  geoFilter(field: string, lon: number, lat: number, radius: number, unit: string = "km"): this {
    this.geoFilters ??= [];
    this.geoFilters.push([field, lon, lat, radius, unit]);
    return this;
  }

  limitIds(...ids: unknown[]): this {
    this._limitIds = ids;
    return this;
  }

  paging(offset: number, limit: number): this {
    this.options.limit = [offset, limit];
    return this;
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm rbGetKwargs — PERMANENT
   */
  sortBy(
    field: string,
    order: string | { asc?: boolean } | null = null,
    options: { asc?: boolean } = {},
  ): this {
    if (rbObjIsKindOf(order, Hash)) {
      options = order as { asc?: boolean };
      order = null;
    }
    const { asc = true, ...rest } = options;
    rbGetKwargs(rest, []);
    const direction =
      order == null ? (asc ? "ASC" : "DESC") : rbObjAsString(order as string).toUpperCase();
    this.options.sortby = [field, direction];
    return this;
  }

  return(...fields: string[]): this {
    this.returnFields = fields;
    this.returnFieldsDecode = {};
    return this;
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  returnField(
    field: string,
    {
      asField = null,
      decodeField = true,
      ...rest
    }: { asField?: string | null; decodeField?: boolean } = {},
  ): this {
    rbGetKwargs(rest, []);
    this.returnFields ??= [];
    this.returnFieldsDecode ??= {};

    this.returnFields.push(field);
    hashAset(this.returnFieldsDecode, asField ?? field, decodeField);

    if (asField != null) {
      this.returnFields.push("AS", asField);
    }

    return this;
  }

  language(lang: string): this {
    this._language = lang;
    return this;
  }

  verbatim(): this {
    this._verbatim = true;
    return this;
  }

  expander(expanderName: string): this {
    this._expander = expanderName;
    return this;
  }

  noStopwords(): this {
    this._noStopwords = true;
    return this;
  }

  withScores(): this {
    this.options.withscores = true;
    return this;
  }

  scorer(scorerName: string): this {
    this.options.scorer = scorerName;
    return this;
  }

  withPayloads(): this {
    this._withPayloads = true;
    return this;
  }

  slop(value: number): this {
    this._slop = value;
    return this;
  }

  inOrder(): this {
    this._inOrder = true;
    return this;
  }

  timeout(milliseconds: number): this {
    this._timeout = milliseconds;
    return this;
  }

  noContent(): this {
    this._noContent = true;
    return this;
  }

  limitFields(...fields: unknown[]): this {
    this._limitFields = fields;
    return this;
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  highlight({
    fields = null,
    tags = ["<b>", "</b>"],
    ...rest
  }: { fields?: unknown; tags?: string[] } = {}): this {
    rbGetKwargs(rest, []);
    this.highlightOptions = {
      fields: rbFArray(fields),
      tags,
    };
    return this;
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  summarize({
    fields = null,
    separator = "...",
    len = 20,
    frags = 3,
    ...rest
  }: { fields?: unknown; separator?: string; len?: number; frags?: number } = {}): this {
    rbGetKwargs(rest, []);
    this.summarizeOptions = {
      fields: rbFArray(fields),
      separator,
      len,
      frags,
    };
    return this;
  }

  dialect(dialectVersion: number | null): this {
    this.options.dialect = dialectVersion;
    return this;
  }

  explainScore(): this {
    this.options.explainscore = true;
    return this;
  }

  limitIdsValue(): unknown[] | null {
    return this._limitIds;
  }

  languageValue(): string | null {
    return this._language;
  }

  verbatimValue(): boolean {
    return this._verbatim;
  }

  noStopwordsValue(): boolean {
    return this._noStopwords;
  }

  noContentValue(): boolean {
    return this._noContent;
  }

  withPayloadsValue(): boolean {
    return this._withPayloads;
  }

  slopValue(): number | null {
    return this._slop;
  }

  inOrderValue(): boolean {
    return this._inOrder;
  }

  timeoutValue(): number | null {
    return this._timeout;
  }

  limitFieldsValue(): unknown[] | null {
    return this._limitFields;
  }

  expanderValue(): string | null {
    return this._expander;
  }

  or_(block?: (collection: PredicateCollection) => unknown): this {
    return this.newCollection("or", block);
  }

  and_(block?: (collection: PredicateCollection) => unknown): this {
    return this.newCollection("and", block);
  }

  addPredicate(predicate: Predicate | PredicateCollection): this {
    this._predicateCollection.at(-1)!.add(predicate);
    return this;
  }

  newCollection(type: string, block?: (collection: PredicateCollection) => unknown): this {
    const collection = new PredicateCollection(type);
    this._predicateCollection.push(collection);
    if (block) block(collection);
    this._predicateCollection.pop();
    this._predicateCollection.at(-1)!.add(collection);
    return this;
  }

  tag(field: string): TagField {
    return new TagField(field, this);
  }

  text(field: string): TextField {
    return new TextField(field, this);
  }

  numeric(field: string): NumericField {
    return new NumericField(field, this);
  }

  toRedisArgs(): unknown[] {
    const args: unknown[] = [this.queryString()];
    this.appendBooleanOptions(args);
    this.appendScorer(args);
    this.appendWithScores(args);
    this.appendLimitFields(args);
    this.appendLimitIds(args);
    this.appendFilters(args);
    this.appendGeoFilters(args);
    this.appendReturnFields(args);
    this.appendSummarizeOptions(args);
    this.appendHighlightOptions(args);
    this.appendSlop(args);
    this.appendTimeout(args);
    this.appendLanguage(args);
    this.appendExpander(args);
    this.appendInOrder(args);
    this.appendSortBy(args);
    this.appendLimit(args);
    this.appendDialect(args);
    return args.flat(Infinity);
  }

  evaluate(block?: (this: Query) => unknown): unknown {
    if (block) {
      return block.call(this);
    }
    return null;
  }

  /** @internal */
  private queryString(): string {
    if (this._predicateCollection[0].predicates.length === 0) {
      return this._base ?? "*";
    } else {
      return this._predicateCollection[0].toString();
    }
  }

  /** @internal */
  private appendBooleanOptions(args: unknown[]): void {
    if (this._noContent) args.push("NOCONTENT");
    if (this._verbatim) args.push("VERBATIM");
    if (this._noStopwords) args.push("NOSTOPWORDS");
    if (this._withPayloads) args.push("WITHPAYLOADS");
  }

  /** @internal */
  private appendScorer(args: unknown[]): void {
    if (this.options.scorer != null) args.push("SCORER", this.options.scorer);
  }

  /** @internal */
  private appendWithScores(args: unknown[]): void {
    if (this.options.withscores || this.options.explainscore) args.push("WITHSCORES");
    if (this.options.explainscore) args.push("EXPLAINSCORE");
  }

  /** @internal */
  private appendLimitFields(args: unknown[]): void {
    if (this._limitFields && this._limitFields.length !== 0) {
      args.push("INFIELDS", this._limitFields.length, ...this._limitFields.map(rbObjAsString));
    }
  }

  /** @internal */
  private appendLimitIds(args: unknown[]): void {
    if (this._limitIds && this._limitIds.length !== 0) {
      args.push("INKEYS", this._limitIds.length, ...this._limitIds);
    }
  }

  /** @internal */
  private appendFilters(args: unknown[]): void {
    for (const [field, min, max] of this.filters) {
      args.push("FILTER", field, min, max);
    }
  }

  /** @internal */
  private coerceFilterBound(value: unknown): unknown {
    if (rbObjIsKindOf(value, rbCNumeric)) return value;

    const token = rbObjAsString(value);
    const body = token.startsWith("(") ? token.slice(1) : token;
    if (/^[+-]?inf$/i.test(body)) return token;

    kernelFloat(body);
    return token;
  }

  /** @internal */
  private appendGeoFilters(args: unknown[]): void {
    for (const [field, lon, lat, radius, unit] of this.geoFilters ?? []) {
      args.push("GEOFILTER", field, lon, lat, radius, unit);
    }
  }

  /** @internal */
  private appendReturnFields(args: unknown[]): void {
    if (this.returnFields && this.returnFields.length !== 0) {
      args.push("RETURN", this.returnFields.length, ...this.returnFields);
    }
  }

  /** @internal */
  private appendSummarizeOptions(args: unknown[]): void {
    if (this.summarizeOptions) {
      args.push("SUMMARIZE");
      const fields = this.summarizeOptions.fields!;
      if (fields.some((field) => field != null && field !== false)) {
        args.push("FIELDS", fields.length, ...fields.map(rbObjAsString));
      }
      args.push("FRAGS", this.summarizeOptions.frags);
      args.push("LEN", this.summarizeOptions.len);
      args.push("SEPARATOR", this.summarizeOptions.separator);
    }
  }

  /** @internal */
  private appendHighlightOptions(args: unknown[]): void {
    if (this.highlightOptions) {
      args.push("HIGHLIGHT");
      const fields = this.highlightOptions.fields!;
      if (fields.some((field) => field != null && field !== false)) {
        args.push("FIELDS", fields.length, ...fields.map(rbObjAsString));
      }
      args.push("TAGS", ...this.highlightOptions.tags!);
    }
  }

  /** @internal */
  private appendSlop(args: unknown[]): void {
    if (this._slop != null) args.push("SLOP", this._slop);
  }

  /** @internal */
  private appendTimeout(args: unknown[]): void {
    if (this._timeout != null) args.push("TIMEOUT", this._timeout);
  }

  /** @internal */
  private appendLanguage(args: unknown[]): void {
    if (this._language != null) args.push("LANGUAGE", this._language);
  }

  /** @internal */
  private appendExpander(args: unknown[]): void {
    if (this._expander != null) args.push("EXPANDER", this._expander);
  }

  /** @internal */
  private appendInOrder(args: unknown[]): void {
    if (this._inOrder) args.push("INORDER");
  }

  /** @internal */
  private appendSortBy(args: unknown[]): void {
    if (this.options.sortby) {
      args.push("SORTBY", this.options.sortby[0], this.options.sortby[1]);
    }
  }

  /** @internal */
  private appendLimit(args: unknown[]): void {
    if (this.options.limit) {
      args.push("LIMIT", this.options.limit[0], this.options.limit[1]);
    }
  }

  /** @internal */
  private appendDialect(args: unknown[]): void {
    if (this.options.dialect != null) args.push("DIALECT", this.options.dialect);
  }
}

export class Predicate {
  static readonly TEXT_SPECIAL_CHARACTERS: readonly string[] = Object.freeze([
    ...",.<>{}[]\"':;!@#$%^&*()-+=~|/\\",
  ]);
  static readonly TAG_SPECIAL_CHARACTERS: readonly string[] = Object.freeze([
    ...Predicate.TEXT_SPECIAL_CHARACTERS,
    " ",
  ]);
  static readonly TEXT_ESCAPE_PATTERN: RegExp = Object.freeze(
    rbRegSUnion(Predicate.TEXT_SPECIAL_CHARACTERS),
  );
  static readonly TAG_ESCAPE_PATTERN: RegExp = Object.freeze(
    rbRegSUnion(Predicate.TAG_SPECIAL_CHARACTERS),
  );

  readonly field: string;

  constructor(field: string) {
    this.field = field;
  }

  toString(): string {
    throw new NotImplementedError();
  }

  /** @internal */
  protected escapeText(value: unknown): string {
    return rbObjAsString(value).replace(
      new RegExp(Predicate.TEXT_ESCAPE_PATTERN, "g"),
      (char) => `\\${char}`,
    );
  }

  /** @internal */
  protected escapeTag(value: unknown): string {
    return rbObjAsString(value).replace(
      new RegExp(Predicate.TAG_ESCAPE_PATTERN, "g"),
      (char) => `\\${char}`,
    );
  }
}

export class TagEqualityPredicate extends Predicate {
  /** @internal */
  private _value: unknown;

  constructor(field: string, value: unknown) {
    super(field);
    this._value = value;
  }

  override toString(): string {
    return `(@${this.field}:{${this.escapeTag(this._value)}})`;
  }
}

export class TextMatchPredicate extends Predicate {
  /** @internal */
  private _pattern: string;
  /** @internal */
  private _raw: boolean;

  /** @inventedArm rbGetKwargs — PERMANENT */
  constructor(field: string, pattern: string, { raw = false, ...rest }: { raw?: boolean } = {}) {
    rbGetKwargs(rest, []);
    super(field);
    this._pattern = pattern;
    this._raw = raw;
  }

  override toString(): string {
    const pattern = this._raw ? this._pattern : this.escapeText(this._pattern);
    return `(@${this.field}:(${pattern}))`;
  }
}

export class RangePredicate extends Predicate {
  /** @internal */
  private _min: unknown;
  /** @internal */
  private _max: unknown;

  constructor(field: string, min: unknown, max: unknown) {
    super(field);
    this._min = min;
    this._max = max;
  }

  override toString(): string {
    return `(@${this.field}:[${rbObjAsString(this._min)} ${rbObjAsString(this._max)}])`;
  }
}

export class PredicateCollection {
  readonly type: string;
  readonly predicates: (Predicate | PredicateCollection)[];

  constructor(type: string) {
    this.type = type;
    this.predicates = [];
  }

  add(predicate: Predicate | PredicateCollection): (Predicate | PredicateCollection)[] {
    this.predicates.push(predicate);
    return this.predicates;
  }

  toString(): string {
    const joiner = this.type === "or" ? " | " : " ";
    return `(${this.predicates.join(joiner)})`;
  }
}
