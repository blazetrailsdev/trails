import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { ActionController } from "@blazetrails/actionpack";
import {
  ActiveSupportJSON,
  camelize,
  dasherize,
  htmlSafe,
  isPlainObject,
  jsonEscape,
  parameterize,
  transformKeys,
  underscore,
  type SafeBuffer,
} from "@blazetrails/activesupport";
import { compactBlank } from "@blazetrails/activesupport/hash-utils";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { rbFSend, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { InertiaRails } from "./namespaces.js";

type TagData = Record<string, unknown>;

export type TagHelper = object;

export interface MetaTagOptions {
  tagName?: string | null;
  headKey?: string | null;
  allowDuplicates?: boolean;
  type?: string | null;
  title?: string;
  innerContent?: unknown;
  [attribute: string]: unknown;
}

export class MetaTag {
  static readonly UNARY_TAGS: readonly string[] = Object.freeze([
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "keygen",
    "link",
    "meta",
    "source",
    "track",
    "wbr",
  ]);

  static readonly LD_JSON_TYPE = "application/ld+json";
  static readonly DEFAULT_SCRIPT_TYPE = "text/plain";

  static readonly GENERATABLE_HEAD_KEY_PROPERTIES: readonly string[] = Object.freeze([
    "name",
    "property",
    "httpEquiv",
  ]);

  /** @internal */
  private _tagName: string;
  /** @internal */
  private _tagData: TagData;
  /** @internal */
  private _tagType: string | null;
  /** @internal */
  private _allowDuplicates: boolean;
  /** @internal */
  private _headKey: string;

  constructor({
    tagName = null,
    headKey = null,
    allowDuplicates = false,
    type = null,
    ...tagData
  }: MetaTagOptions = {}) {
    if (this.isShortenedTitleTag(tagName, tagData)) {
      this._tagName = "title";
      this._tagData = { innerContent: tagData.title };
    } else {
      this._tagName = tagName == null ? "meta" : tagName;
      this._tagData = tagData;
    }
    this._tagType = this.determineTagType(type);
    this._allowDuplicates = allowDuplicates;
    this._headKey = this._tagName === "title" ? "title" : (headKey ?? this.generateHeadKey());
  }

  asJson(_options: unknown = null): Record<string, unknown> {
    const result: Record<string, unknown> = {
      tagName: this._tagName,
      headKey: this._headKey,
      type: this._tagType,
    };
    Object.assign(
      result,
      transformKeys(this._tagData, (k) => camelize(k, "lower")),
    );
    return compactBlank(result);
  }

  toTag(
    tagHelper: TagHelper | null = null,
    { inertiaAttribute = null }: { inertiaAttribute?: string | null } = {},
  ): SafeBuffer {
    tagHelper ??= ActionController.Base.helpers().tag();
    inertiaAttribute ??= InertiaRails.configuration().headAttribute;
    const data: TagData = {
      ...this._tagData,
      type: this._tagType,
      [inertiaAttribute]: this._headKey,
    };

    const innerContent: unknown =
      this._tagName === "script"
        ? this.tagScriptInnerContent(hashDelete(data, "innerContent"))
        : hashDelete(data, "innerContent");

    const attributes = transformKeys(data, (k) => dasherize(underscore(k)));
    if (MetaTag.UNARY_TAGS.includes(this._tagName)) {
      return rbFSend(tagHelper, this._tagName, attributes) as SafeBuffer;
    } else {
      return rbFSend(tagHelper, this._tagName, innerContent, attributes) as SafeBuffer;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  get(key: string): unknown {
    if (key === "tagName") return this._tagName;
    if (key === "headKey") return this._headKey;
    if (key === "type") return this._tagType;

    return this._tagData[key];
  }

  /** @internal */
  private tagScriptInnerContent(content: unknown): unknown {
    if (Array.isArray(content) || isPlainObject(content)) {
      return htmlSafe(String(jsonEscape(ActiveSupportJSON.encode(content))));
    } else {
      return content;
    }
  }

  /** @internal */
  private isShortenedTitleTag(tagName: string | null, tagData: TagData): boolean {
    const keys = Object.keys(tagData);
    return tagName == null && keys.length === 1 && keys[0] === "title";
  }

  /** @internal */
  private determineTagType(type: string | null): string | null {
    if (this._tagName !== "script") return type;

    return type === MetaTag.LD_JSON_TYPE ? MetaTag.LD_JSON_TYPE : MetaTag.DEFAULT_SCRIPT_TYPE;
  }

  /** @internal */
  private generateHeadKey(): string {
    return this.generateMetaHeadKey() ?? `${this._tagName}-${this.tagDigest()}`;
  }

  /** @internal */
  private tagDigest(): string {
    const signature = Object.entries(this._tagData)
      .map(([k, v]): [string, unknown] => [underscore(k), v])
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${k}=${rbObjAsString(v)}`)
      .join("&");
    return Digest.SHA256.hexdigest(signature).slice(0, 8);
  }

  /** @internal */
  private generateMetaHeadKey(): string | null {
    if (this._tagName !== "meta") return null;
    if (Object.hasOwn(this._tagData, "charset")) return "meta-charset";

    for (const key of MetaTag.GENERATABLE_HEAD_KEY_PROPERTIES) {
      if (!Object.hasOwn(this._tagData, key)) continue;

      return [
        "meta",
        underscore(key),
        parameterize(this._tagData[key] as string),
        this._allowDuplicates ? this.tagDigest() : null,
      ]
        .filter((part) => part != null)
        .join("-");
    }

    return null;
  }
}
