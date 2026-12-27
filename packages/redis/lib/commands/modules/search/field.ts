import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { rbDbl2num } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString, TopLevel } from "@blazetrails/ruby-compat/object";
import { CommandError } from "../../../errors.js";
import type { Query } from "./query.js";

/** @noRailsEquivalent PERMANENT */
export type FieldOptions = {
  as?: string | null;
  separator?: string | null;
  caseSensitive?: boolean | null;
  noIndex?: boolean | null;
  indexMissing?: boolean | null;
  indexEmpty?: boolean | null;
  sortable?: boolean | null;
  withsuffixtrie?: boolean | null;
  noStem?: boolean | null;
  weight?: number | null;
  phonetic?: string | null;
};

export class Field {
  readonly name: string;
  readonly type: string;
  readonly options: FieldOptions;
  readonly aliasName: string | null;
  query: Query | null;

  constructor(name: string, type: string, query: Query | null = null, options: FieldOptions = {}) {
    this.name = String(name);
    this.type = type;
    this.query = query;
    this.options = { ...options };
    this.aliasName = this.options.as ?? null;
    delete this.options.as;
  }

  toArgs(): unknown[] {
    const args: unknown[] = [this.name];
    if (this.aliasName != null) args.push("AS", this.aliasName);
    args.push(String(this.type).toUpperCase());

    if (this.type === "tag") {
      if (this.options.separator != null) args.push("SEPARATOR", this.options.separator);
      if (this.options.caseSensitive) args.push("CASESENSITIVE");
    }

    if (this.options.noIndex) args.push("NOINDEX");
    if (this.options.indexMissing) args.push("INDEXMISSING");
    if (this.options.indexEmpty) args.push("INDEXEMPTY");
    if (this.options.sortable) args.push("SORTABLE");
    if (this.options.withsuffixtrie) args.push("WITHSUFFIXTRIE");

    return args;
  }
}

export class TagField extends Field {
  constructor(name: string, query: Query | null = null, options: FieldOptions = {}) {
    super(name, "tag", query, options);
  }

  eq(value: unknown): Query {
    return this.query!.addPredicate(
      new TopLevel.Redis!.Commands.Search.TagEqualityPredicate(this.aliasName ?? this.name, value),
    );
  }
}

export class TextField extends Field {
  constructor(name: string, query: Query | null = null, options: FieldOptions = {}) {
    super(name, "text", query, options);
    if (options.phonetic != null) {
      const validMatchers = ["dm:en", "dm:fr", "dm:pt", "dm:es"];
      if (!validMatchers.includes(options.phonetic)) {
        throw new ArgumentError(
          `Invalid phonetic matcher. Supported matchers are: ${validMatchers.join(", ")}`,
        );
      }
    }
  }

  override toArgs(): unknown[] {
    const args: unknown[] = [this.name];
    if (this.aliasName != null) args.push("AS", this.aliasName);
    args.push(String(this.type).toUpperCase());
    if (this.options.noStem) args.push("NOSTEM");
    if (this.options.weight != null) args.push("WEIGHT", rbObjAsString(this.options.weight));
    if (this.options.phonetic != null) args.push("PHONETIC", this.options.phonetic);

    if (this.options.noIndex) args.push("NOINDEX");
    if (this.options.indexMissing) args.push("INDEXMISSING");
    if (this.options.indexEmpty) args.push("INDEXEMPTY");
    if (this.options.sortable) args.push("SORTABLE");
    if (this.options.withsuffixtrie) args.push("WITHSUFFIXTRIE");

    return args;
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  match(pattern: string, { raw = false, ...rest }: { raw?: boolean } = {}): Query {
    rbGetKwargs(rest, []);
    return this.query!.addPredicate(
      new TopLevel.Redis!.Commands.Search.TextMatchPredicate(this.aliasName ?? this.name, pattern, {
        raw,
      }),
    );
  }
}

export class NumericField extends Field {
  constructor(name: string, query: Query | null = null, options: FieldOptions = {}) {
    super(name, "numeric", query, options);
  }

  gt(value: unknown): Query {
    return this.query!.addPredicate(
      new TopLevel.Redis!.Commands.Search.RangePredicate(
        this.aliasName ?? this.name,
        `(${rbObjAsString(rbDbl2num(kernelFloat(value)))}`,
        "+inf",
      ),
    );
  }

  lt(value: unknown): Query {
    return this.query!.addPredicate(
      new TopLevel.Redis!.Commands.Search.RangePredicate(
        this.aliasName ?? this.name,
        "-inf",
        `(${rbObjAsString(rbDbl2num(kernelFloat(value)))}`,
      ),
    );
  }

  between(min: unknown, max: unknown): Query {
    return this.query!.addPredicate(
      new TopLevel.Redis!.Commands.Search.RangePredicate(
        this.aliasName ?? this.name,
        rbDbl2num(kernelFloat(min)),
        rbDbl2num(kernelFloat(max)),
      ),
    );
  }
}

export class GeoField extends Field {
  constructor(name: string, query: Query | null = null, options: FieldOptions = {}) {
    super(name, "geo", query, options);
  }
}

export class GeoShapeField extends Field {
  static readonly FLAT = "FLAT";
  static readonly SPHERICAL = "SPHERICAL";

  /** @internal */
  private _coordSystem: string | null;

  constructor(name: string, coordSystem: string | null = null, options: FieldOptions = {}) {
    super(name, "geoshape", null, options);
    this._coordSystem = coordSystem;
  }

  override toArgs(): unknown[] {
    const args: unknown[] = [this.name];
    if (this.aliasName != null) args.push("AS", this.aliasName);
    args.push(String(this.type).toUpperCase());
    if (this._coordSystem != null) args.push(this._coordSystem);

    if (this.options.noIndex) args.push("NOINDEX");
    if (this.options.indexMissing) args.push("INDEXMISSING");
    if (this.options.sortable) args.push("SORTABLE");

    return args;
  }
}

export class VectorField extends Field {
  readonly algorithm: string;
  readonly attributes: Record<string, string>;

  constructor(
    name: string,
    algorithm: string,
    attributes: Record<string, unknown> = {},
    options: FieldOptions = {},
  ) {
    if (!["FLAT", "HNSW", "SVS-VAMANA"].includes(String(algorithm).toUpperCase())) {
      throw new ArgumentError(
        "Realtime vector indexing supporting 3 Indexing Methods: 'FLAT', 'HNSW', and 'SVS-VAMANA'",
      );
    }

    if (options.sortable) {
      throw new CommandError("Vector fields cannot be sortable");
    }
    if (options.noIndex) {
      throw new CommandError("Vector fields cannot have no_index option");
    }

    super(name, "vector", null, options);
    this.algorithm = String(algorithm).toUpperCase();
    this.attributes = Object.fromEntries(
      Object.entries(attributes).map(([k, v]) => [
        k.replace(/([a-z\d])([A-Z])/g, "$1_$2").toUpperCase(),
        rbObjAsString(v).toUpperCase(),
      ]),
    );
  }

  addAttribute(key: string, value: unknown): string {
    return (this.attributes[key.replace(/([a-z\d])([A-Z])/g, "$1_$2").toUpperCase()] =
      rbObjAsString(value).toUpperCase());
  }

  override toArgs(): unknown[] {
    let args: unknown[] = [this.name];
    if (this.aliasName != null) args.push("AS", this.aliasName);
    args = [...args, ...this.fieldArgs()];
    return args;
  }

  args(): unknown[] {
    return this.fieldArgs();
  }

  /** @internal */
  private fieldArgs(): unknown[] {
    const args: unknown[] = ["VECTOR"];
    args.push(this.algorithm);
    args.push(Object.keys(this.attributes).length * 2);
    for (const [k, v] of Object.entries(this.attributes)) {
      args.push(k, v);
    }
    return args;
  }
}
