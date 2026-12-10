import { ActionController } from "@blazetrails/actionpack";
import { Tryable } from "@blazetrails/activesupport";
import { max } from "@blazetrails/ruby-compat/comparable";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Responders } from "./namespaces.js";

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
    const timestamp = max(
      this.resources
        .map((resource) =>
          rbObjRespondTo(resource, "updatedAt")
            ? (Tryable.try((resource as { updatedAt: object | null }).updatedAt, "utc") ?? null)
            : null,
        )
        .filter((x) => x != null),
    );

    if (timestamp != null) this.controller.response.lastModified ||= timestamp;

    const fresh = this.request.fresh(this.controller.response);
    if (fresh != null && fresh !== false) await this.head(":not_modified");
    return fresh;
  },

  /** @internal */
  isDoHttpCache(this: HttpCacheResponderHost): boolean {
    if (!this.isGet() || this._httpCache === false) return false;
    const performCaching = (ActionController.Base as { performCaching?: unknown }).performCaching;
    if (performCaching == null || performCaching === false) return false;
    const persisted = this.isPersisted();
    return persisted != null && persisted !== false && rbObjRespondTo(this.resource, "updatedAt");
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
