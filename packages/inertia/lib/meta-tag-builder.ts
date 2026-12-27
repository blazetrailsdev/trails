import { isPlainObject } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rtest } from "@blazetrails/ruby-compat/object";
import { MetaTag, type MetaTagOptions } from "./meta-tag.js";

export type MetaTags = MetaTagOptions | MetaTags[];

export class MetaTagBuilder {
  /** @internal */
  private _metaTags: Map<string, MetaTag>;

  constructor() {
    this._metaTags = new Map();
  }

  get metaTags(): MetaTag[] {
    return [...this._metaTags.values()];
  }

  get title(): string | null {
    return (this._metaTags.get("title")?.get("innerContent") ?? null) as string | null;
  }

  add(metaTag: MetaTags): this {
    if (Array.isArray(metaTag)) {
      for (const tag of metaTag) this.add(tag);
    } else if (isPlainObject(metaTag)) {
      this.addNewTag(metaTag);
    } else {
      throw new ArgumentError("Meta tag must be a Hash or Array of Hashes");
    }

    return this;
  }

  remove(headKey?: string | ((tag: MetaTag) => unknown) | null): this;
  remove(headKey: string | null, block: ((tag: MetaTag) => unknown) | null): this;
  remove(
    headKey: string | ((tag: MetaTag) => unknown) | null = null,
    block: ((tag: MetaTag) => unknown) | null = null,
  ): this {
    if (typeof headKey === "function") [headKey, block] = [null, headKey];
    if (headKey != null && block) {
      throw new ArgumentError("Cannot provide both head_key and a block");
    }
    if (headKey == null && !block) {
      throw new ArgumentError("Must provide either head_key or a block");
    }

    if (headKey != null) {
      this._metaTags.delete(headKey);
    } else {
      for (const [key, tag] of this._metaTags) if (rtest(block!(tag))) this._metaTags.delete(key);
    }

    return this;
  }

  clear(): this {
    this._metaTags.clear();

    return this;
  }

  /** @internal */
  private addNewTag(newTagData: MetaTagOptions): void {
    const newTag = new MetaTag(newTagData);
    this._metaTags.set(newTag.get("headKey") as string, newTag);
  }
}
