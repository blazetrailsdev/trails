import { ActionController } from "@blazetrails/actionpack";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Responders } from "./namespaces.js";

type Timestamp = { utc?(): Timestamp; valueOf(): number };

interface HttpCacheResponderHost {
  _httpCache: unknown;
  controller: { response: { lastModified?: unknown } };
  request: { fresh(response: unknown): unknown };
  resource: unknown;
  resources: unknown[];
  head(status: string): unknown;
  isGet(): boolean;
  isDoHttpCache(): boolean;
  doHttpCacheBang(): Promise<unknown>;
  isPersisted(): unknown;
}

export const HttpCacheResponder = {
  async toFormat(this: HttpCacheResponderHost): Promise<unknown> {
    const cached = this.isDoHttpCache() ? await this.doHttpCacheBang() : false;
    if (cached != null && cached !== false) return;
    return rbCallSuper(this, HttpCacheResponder.toFormat);
  },

  /** @internal */
  async doHttpCacheBang(this: HttpCacheResponderHost): Promise<unknown> {
    const timestamp = this.resources
      .map((resource) => {
        if (rbObjRespondTo(resource, "updatedAt")) {
          const updatedAt = (resource as { updatedAt: Timestamp | null }).updatedAt;
          return updatedAt == null
            ? null
            : rbObjRespondTo(updatedAt, "utc")
              ? updatedAt.utc!()
              : updatedAt;
        }
        return null;
      })
      .filter((x) => x != null)
      .reduce<Timestamp | null>(
        (max, t) => (max == null || t.valueOf() > max.valueOf() ? t : max),
        null,
      );

    if (timestamp != null) this.controller.response.lastModified ||= timestamp;

    const fresh = this.request.fresh(this.controller.response);
    if (fresh != null && fresh !== false) await this.head(":not_modified");
    return fresh;
  },

  /** @internal */
  isDoHttpCache(this: HttpCacheResponderHost): boolean {
    const persisted = this.isPersisted();
    const performCaching = (ActionController.Base as { performCaching?: unknown }).performCaching;
    return (
      this.isGet() &&
      this._httpCache !== false &&
      performCaching != null &&
      performCaching !== false &&
      persisted != null &&
      persisted !== false &&
      rbObjRespondTo(this.resource, "updatedAt")
    );
  },

  /** @internal */
  isPersisted(this: HttpCacheResponderHost): unknown {
    return rbObjRespondTo(this.resource, "isPersisted")
      ? (this.resource as { isPersisted(): unknown }).isPersisted()
      : true;
  },
};

Responders.HttpCacheResponder = HttpCacheResponder;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => HttpCacheResponder, null, "Responders::HttpCacheResponder"]]);
