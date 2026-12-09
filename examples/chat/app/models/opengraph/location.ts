/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include ActiveModel::Validations`; the class/interface merge is how `include()` surfaces those members on the type side. */
import { include } from "@blazetrails/activesupport";
import { Validations } from "@blazetrails/activemodel/validations";
import { Trails } from "@blazetrails/trailties";
import { URI } from "@blazetrails/ruby-compat/uri";
import { HTTP as URIHTTP } from "@blazetrails/ruby-compat/uri/http";
import { PrivateNetworkGuard } from "../../../lib/restricted-http/private-network-guard.ts";
import { Fetch } from "./fetch.ts";

type URL = InstanceType<typeof URIHTTP>;

const FILES_AND_MEDIA_URL_REGEX =
  /\bhttps?:\/\/\S+\.(?:zip|tar|tar\.gz|tar\.bz2|tar\.xz|gz|bz2|rar|7z|dmg|exe|msi|pkg|deb|iso|jpg|jpeg|png|gif|bmp|mp4|mov|avi|mkv|wmv|flv|heic|heif|mp3|wav|ogg|aac|wma|webm|ogv|mpg|mpeg)\b/;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include ActiveModel::Validations`.
export interface Location extends Validations {}

export class Location {
  declare static validate: (...args: unknown[]) => void;

  url: string;
  private _parsedUrl?: URL | null;
  private _resolvedIp?: string | null;

  static {
    include(this, Validations);

    this.validate(":validateUrl", ":validateUrlIsPublic");
  }

  constructor(url: string) {
    this.url = url;
  }

  async readHtml(): Promise<string | null | undefined> {
    if ((await this.isValid()) && !FILES_AND_MEDIA_URL_REGEX.test(this.url)) {
      return await this.fetchHtml();
    }
    return null;
  }

  async fetchContentType(): Promise<string | null> {
    try {
      if (await this.isValid()) {
        return await new Fetch().fetchContentType(this.parsedUrl!, { ip: await this.resolvedIp() });
      }
      return null;
    } catch (e) {
      Trails.logger!.warn(`Failed to fetch ${this.parsedUrl} at ${await this.resolvedIp()} (${e})`);
      return null;
    }
  }

  async resolvedIp(): Promise<string | null> {
    if (this._resolvedIp !== undefined) return this._resolvedIp;
    try {
      return (this._resolvedIp = await PrivateNetworkGuard.resolve(this.parsedUrl!.host!));
    } catch {
      return (this._resolvedIp = null);
    }
  }

  private validateUrl(): void {
    if (!(this.parsedUrl instanceof URIHTTP)) this.errors.add("url", "is invalid");
  }

  private async validateUrlIsPublic(): Promise<void> {
    if ((await this.resolvedIp()) == null) this.errors.add("url", "is not public");
  }

  get parsedUrl(): URL | null {
    if (this._parsedUrl !== undefined) return this._parsedUrl;
    try {
      return (this._parsedUrl = URI.parse(this.url) as URL);
    } catch {
      return (this._parsedUrl = null);
    }
  }

  private async fetchHtml(): Promise<string | null> {
    try {
      return await new Fetch().fetchDocument(this.parsedUrl!, { ip: await this.resolvedIp() });
    } catch (e) {
      Trails.logger!.warn(`Failed to fetch ${this.parsedUrl} at ${await this.resolvedIp()} (${e})`);
      return null;
    }
  }
}
