import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";

export const IndexType = Object.freeze({ HASH: "HASH", JSON: "JSON" } as const);

export class IndexDefinition {
  readonly args: unknown[];
  readonly prefixes: unknown[];
  readonly indexType: string | null;

  /** @inventedArm rbGetKwargs — PERMANENT */
  constructor({
    prefix = [],
    filter = null,
    languageField = null,
    language = null,
    scoreField = null,
    score = 1.0,
    payloadField = null,
    indexType = null,
    ...rest
  }: {
    prefix?: string | string[] | null;
    filter?: string | null;
    languageField?: string | null;
    language?: string | null;
    scoreField?: string | null;
    score?: number | null;
    payloadField?: string | null;
    indexType?: string | null;
  } = {}) {
    rbGetKwargs(rest, []);
    this.args = [];
    this.indexType = indexType;
    this.prefixes = rbObjDup(rbFArray(prefix));
    this.appendIndexType(indexType);
    this.appendPrefix(this.prefixes);
    this.appendFilter(filter);
    this.appendLanguage(languageField, language);
    this.appendScore(scoreField, score);
    this.appendPayload(payloadField);
  }

  /** @internal */
  private appendIndexType(indexType: string | null): void {
    if (indexType === IndexType.HASH) {
      this.args.push("ON", "HASH");
    } else if (indexType === IndexType.JSON) {
      this.args.push("ON", "JSON");
    } else if (indexType != null) {
      throw new ArgumentError("index_type must be IndexType::HASH or IndexType::JSON");
    }
  }

  /** @internal */
  private appendPrefix(prefix: unknown[]): void {
    if (prefix.length !== 0) {
      this.args.push("PREFIX");
      this.args.push(prefix.length);
      for (const p of prefix) this.args.push(p);
    }
  }

  /** @internal */
  private appendFilter(filter: string | null): void {
    if (filter != null) {
      this.args.push("FILTER");
      this.args.push(filter);
    }
  }

  /** @internal */
  private appendLanguage(languageField: string | null, language: string | null): void {
    if (languageField != null) {
      this.args.push("LANGUAGE_FIELD");
      this.args.push(languageField);
    }
    if (language != null) {
      this.args.push("LANGUAGE");
      this.args.push(language);
    }
  }

  /** @internal */
  private appendScore(scoreField: string | null, score: number | null): void {
    if (scoreField != null) {
      this.args.push("SCORE_FIELD");
      this.args.push(scoreField);
    }
    if (score != null) {
      this.args.push("SCORE");
      this.args.push(score);
    }
  }

  /** @internal */
  private appendPayload(payloadField: string | null): void {
    if (payloadField != null) {
      this.args.push("PAYLOAD_FIELD");
      this.args.push(payloadField);
    }
  }
}
