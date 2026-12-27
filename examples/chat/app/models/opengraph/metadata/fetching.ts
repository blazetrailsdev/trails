import { Concern, extend, isPresent } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";
import { InvalidURIError, URI } from "@blazetrails/ruby-compat/uri";
import { Document } from "../document.ts";
import { Location } from "../location.ts";
import type { Metadata } from "../metadata.ts";

const TWITTER_HOSTS = ["twitter.com", "www.twitter.com", "x.com", "www.x.com"];
const FX_TWITTER_HOST = "fxtwitter.com";
const ALLOWED_IMAGE_CONTENT_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

const ClassMethods = {
  async fromUrl(this: typeof Metadata, url: string): Promise<Metadata> {
    const document = await ClassMethods.fetchDocument(url);
    const attributes = document.opengraphAttributes;
    return new this({
      ...attributes,
      url: await ClassMethods.validCanonicalUrl(attributes.url ?? null, url),
      image: await ClassMethods.validImageContentType(attributes.image ?? null),
    });
  },

  /** @internal */
  async fetchDocument(untrustedUrl: string): Promise<Document> {
    return ClassMethods.isTweetUrl(untrustedUrl)
      ? await ClassMethods.fetchFxtwitterDocument(untrustedUrl)
      : await ClassMethods.fetchNonFxtwitterDocument(untrustedUrl);
  },

  /** @internal @missingRailsCall force_encoding — PERMANENT */
  async fetchFxtwitterDocument(untrustedUrl: string): Promise<Document> {
    const fxtwitterUrl = ClassMethods.replaceTwitterDomainForOpengraphSupport(untrustedUrl);

    const location = new Location(fxtwitterUrl!);
    return new Document((await location.readHtml()) ?? null);
  },

  /** @internal */
  async fetchNonFxtwitterDocument(untrustedUrl: string): Promise<Document> {
    const location = new Location(untrustedUrl);
    return new Document((await location.readHtml()) ?? null);
  },

  /** @internal */
  async validCanonicalUrl(url: string | null, fallback: string): Promise<string> {
    return url != null && (await new Location(url).isValid()) ? url : fallback;
  },

  /** @internal */
  async validImageContentType(image: string | null): Promise<string | null | undefined> {
    if (!isPresent(image)) return undefined;

    try {
      const contentType = (
        await new Location(URI.parse(image!).toString()).fetchContentType()
      )?.toLowerCase();
      return contentType != null && ALLOWED_IMAGE_CONTENT_TYPES.includes(contentType)
        ? image
        : null;
    } catch (e) {
      Trails.logger!.warn(`Failed to fetch image content tpye: ${image} (${e})`);
      return null;
    }
  },

  /** @internal */
  replaceTwitterDomainForOpengraphSupport(url: string): string | null {
    try {
      const uri = URI.parse(url);
      if (TWITTER_HOSTS.includes(uri.host!)) uri.host = FX_TWITTER_HOST;
      return uri.toString();
    } catch (e) {
      if (e instanceof InvalidURIError) return null;
      throw e;
    }
  },

  /** @internal */
  isTweetUrl(url: string): boolean | null {
    try {
      const uri = URI.parse(url);
      return TWITTER_HOSTS.includes(uri.host!) && isPresent(uri.path) && uri.path !== "/";
    } catch (e) {
      if (e instanceof InvalidURIError) return null;
      throw e;
    }
  },
};

export const Fetching = { ClassMethods };
extend(Fetching, Concern);
