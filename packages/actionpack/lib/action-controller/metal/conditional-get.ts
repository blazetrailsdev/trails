import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { ActionController } from "../../namespaces.js";
import {
  Concern,
  Duration,
  classAttribute,
  extend,
  include,
  Tryable,
} from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { hashDelete, hashReplace, mergeBang } from "@blazetrails/ruby-compat/hash";
import type { Metal } from "../metal.js";
import { Head, type head } from "./head.js";
import type { CacheControlHash } from "../../action-dispatch/http/cache.js";

export type ConditionalGetHost = Pick<Metal, "request" | "response"> & {
  head: OmitThisParameter<typeof head>;
  etaggers: Etagger[];
  freshWhen: typeof freshWhen;
  isStale: typeof isStale;
  expiresIn: typeof expiresIn;
  combineEtags: typeof combineEtags;
};

export interface FreshWhenOptions {
  etag?: unknown;
  weakEtag?: unknown;
  strongEtag?: unknown;
  lastModified?: Date | Time | { epochMilliseconds: number } | false | null | undefined;
  public?: boolean;
  cacheControl?: CacheControlHash;
  template?: string | false | null;
}

export async function freshWhen(
  this: ConditionalGetHost,
  object: unknown = null,
  {
    etag = null,
    weakEtag = null,
    strongEtag = null,
    lastModified = null,
    public: public_ = false,
    cacheControl = {},
    template = null,
  }: FreshWhenOptions = {},
): Promise<void> {
  delete this.response.cacheControl.noStore;
  if (strongEtag == null || strongEtag === false) {
    if (weakEtag == null || weakEtag === false) {
      weakEtag = etag != null && etag !== false ? etag : object;
    }
  }
  if (lastModified == null || lastModified === false) {
    const updatedAt = Tryable.try(object, "updated_at");
    lastModified = (
      updatedAt != null && updatedAt !== false
        ? updatedAt
        : await Tryable.try(object, "maximum", "updated_at")
    ) as Date | null;
  }

  if (strongEtag != null && strongEtag !== false) {
    this.response.strongEtag(
      await this.combineEtags(strongEtag, { lastModified, public: public_, template }),
    );
  } else if ((weakEtag != null && weakEtag !== false) || (template != null && template !== false)) {
    this.response.weakEtag(
      await this.combineEtags(weakEtag, { lastModified, public: public_, template }),
    );
  }

  if (lastModified != null) this.response.lastModified = lastModified;
  if (public_) this.response.cacheControl.public = true;
  mergeBang(this.response.cacheControl, cacheControl);

  if (this.request.fresh(this.response)) await this.head(":not_modified");
}

export async function isStale(
  this: ConditionalGetHost,
  object: unknown = null,
  freshnessKwargs: FreshWhenOptions = {},
): Promise<boolean> {
  await this.freshWhen(object, freshnessKwargs);
  return !this.request.fresh(this.response);
}

export type ExpiresInOptions = {
  public?: boolean | null;
  private?: boolean | null;
  mustRevalidate?: boolean | null;
  staleWhileRevalidate?: number | Duration | null;
  staleIfError?: number | Duration | null;
  immutable?: boolean | null;
} & Record<string, unknown>;

export function expiresIn(
  this: ConditionalGetHost,
  seconds: number | Duration,
  options: ExpiresInOptions = {},
): void {
  delete this.response.cacheControl.noStore;
  Object.assign(this.response.cacheControl, {
    maxAge: seconds,
    public: hashDelete(options, "public"),
    mustRevalidate: hashDelete(options, "mustRevalidate"),
    staleWhileRevalidate: hashDelete(options, "staleWhileRevalidate"),
    staleIfError: hashDelete(options, "staleIfError"),
    immutable: hashDelete(options, "immutable"),
  });
  delete options.private;

  this.response.cacheControl.extras = Object.entries(options).map(
    ([k, v]) => `${k}=${rbObjAsString(v)}`,
  );
  if (!this.response.isDate) this.response.date = Time.now();
}

export function expiresNow(this: ConditionalGetHost): void {
  hashReplace(this.response.cacheControl, { noCache: true });
}

export async function httpCacheForever(
  this: ConditionalGetHost,
  { public: public_ = false }: { public?: boolean } = {},
  block?: () => unknown,
): Promise<void> {
  this.expiresIn(Duration.years(100), { public: public_, immutable: true });

  if (
    await this.isStale(null, {
      etag: this.request.fullpath,
      lastModified: Time.new(2011, 1, 1).utc(),
      public: public_,
    })
  ) {
    await block?.();
  }
}

export function noStore(this: ConditionalGetHost): void {
  hashReplace(this.response.cacheControl, { noStore: true });
}

export function mustUnderstand(this: ConditionalGetHost): void {
  this.response.cacheControl.mustUnderstand = true;
  this.response.cacheControl.noStore = true;
}

export type Etagger = {
  etagger(this: unknown, options: Record<string, unknown>): unknown;
}["etagger"];

export const ClassMethods = {
  etag(this: { etaggers: Etagger[] }, etagger: Etagger): void {
    this.etaggers = [...this.etaggers, etagger];
  },
};

export const ConditionalGet = {
  ClassMethods,
  freshWhen,
  isStale,
  expiresIn,
  expiresNow,
  httpCacheForever,
  noStore,
  mustUnderstand,
  combineEtags,
};
extend(ConditionalGet, Concern);
include(ConditionalGet, Head);
Concern.included.call(ConditionalGet, null, function (this: object) {
  classAttribute.call(this, "etaggers", { default: [] });
});

/** @internal */
export async function combineEtags(
  this: { etaggers: Etagger[] },
  validator: unknown,
  options: Record<string, unknown> = {},
): Promise<unknown[]> {
  const etags: unknown[] = [];
  for (const etagger of this.etaggers) etags.push(await etagger.call(this, options));
  return [validator, ...etags].filter((e) => e !== null && e !== undefined);
}

ActionController.ConditionalGet = ConditionalGet;
