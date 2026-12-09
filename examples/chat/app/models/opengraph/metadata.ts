/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include`; the class/interface merge is how `include()` surfaces those members on the type side. */
import { SanitizeHelper } from "@blazetrails/actionview";
import type { sanitize, stripTags } from "@blazetrails/actionview/helpers/sanitize-helper";
import { Model, ValidationsCallbacks } from "@blazetrails/activemodel";
import { extend, include, isPresent } from "@blazetrails/activesupport";
import { rbDeclareIvar } from "@blazetrails/ruby-compat/object";
import { Fetching } from "./metadata/fetching.ts";
import { Location } from "./location.ts";

export interface Metadata {
  sanitize: typeof sanitize;
  stripTags: typeof stripTags;
}

export class Metadata extends Model {
  declare static beforeValidation: (typeof ValidationsCallbacks.ClassMethods)["beforeValidation"];
  declare static fromUrl: (typeof Fetching.ClassMethods)["fromUrl"];

  static readonly ATTRIBUTES = ["title", "url", "image", "description"] as const;

  declare private _title?: string | null;
  declare private _url?: string | null;
  declare private _image?: string | null;
  declare private _description?: string | null;

  static {
    include(this, ValidationsCallbacks);
    include(this, SanitizeHelper);
    extend(this, Fetching.ClassMethods);
    for (const name of this.ATTRIBUTES) rbDeclareIvar(this, `@${name}`, `_${name}`);

    this.beforeValidation(":sanitizeFields");

    this.validatesPresenceOf("title", "url", "description");
    this.validate(":ensureValidImageUrl");
  }

  get title(): string | null {
    return this._title ?? null;
  }

  set title(value: string | null) {
    this._title = value;
  }

  get url(): string | null {
    return this._url ?? null;
  }

  set url(value: string | null) {
    this._url = value;
  }

  get image(): string | null {
    return this._image ?? null;
  }

  set image(value: string | null) {
    this._image = value;
  }

  get description(): string | null {
    return this._description ?? null;
  }

  set description(value: string | null) {
    this._description = value;
  }

  private sanitizeFields(): void {
    this.title = this.sanitize(this.stripTags(this.title)?.toString())?.toString() ?? null;
    this.description =
      this.sanitize(this.stripTags(this.description)?.toString())?.toString() ?? null;
  }

  private async ensureValidImageUrl(): Promise<void> {
    if (isPresent(this.image)) {
      if (!(await new Location(this.image!).isValid())) this.errors.add("image", "url is invalid");
    }
  }
}
