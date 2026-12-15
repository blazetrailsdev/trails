import { ActionController } from "../../namespaces.js";
import {
  Concern,
  Notifications,
  extend,
  type CacheStore,
  type Duration,
  type Included,
} from "@blazetrails/activesupport";

import { rbFSend } from "@blazetrails/ruby-compat/object";
import type { Request } from "../../action-dispatch/http/request.js";
import { TooManyRequests } from "./exceptions.js";
import type { CallbackOptions, beforeAction } from "../../abstract-controller/callbacks.js";

type Block = (this: any) => unknown;

/** @internal */
export interface RateLimitingClassHost {
  beforeAction: OmitThisParameter<typeof beforeAction>;
  cacheStore: CacheStore | null;
}

interface RateLimitingHost {
  request: Request;
  controllerPath(): string;
}

export const ClassMethods = {
  rateLimit(
    this: RateLimitingClassHost,
    {
      to,
      within,
      by = function (this: RateLimitingHost) {
        return this.request.remoteIp;
      },
      with: with_ = function (this: RateLimitingHost) {
        throw new TooManyRequests();
      },
      store = this.cacheStore!,
      name = null,
      scope = null,
      ...options
    }: {
      to: number;
      within: number | Duration;
      by?: Block | string;
      with?: Block | string;
      store?: CacheStore;
      name?: string | null;
      scope?: string | null;
    } & CallbackOptions,
  ): void {
    this.beforeAction(
      (controller) =>
        (controller as unknown as Included<typeof RateLimiting>).rateLimiting({
          to: to,
          within: within,
          by: by,
          with: with_,
          store: store,
          name: name,
          scope: scope ?? (controller as unknown as RateLimitingHost).controllerPath(),
        }),
      options,
    );
  },
};

export const RateLimiting = { ClassMethods, rateLimiting };
extend(RateLimiting, Concern);

/** @internal */
export async function rateLimiting(
  this: RateLimitingHost,
  {
    to,
    within,
    by,
    with: with_,
    store,
    name,
    scope,
  }: {
    to: number;
    within: number | Duration;
    by: Block | string;
    with: Block | string;
    store: CacheStore;
    name: string | null;
    scope: string;
  },
): Promise<void> {
  by =
    typeof by === "string" && by.startsWith(":")
      ? (rbFSend(this, by.slice(1)) as string)
      : ((by as Block).call(this) as string);

  const cacheKey = ["rate-limit", scope, name, by].filter((x) => x != null).join(":");
  const count = await store.increment(cacheKey, 1, { expiresIn: within });
  if (count != null && count > to) {
    await Notifications.instrument(
      "rate_limit.action_controller",
      {
        request: this.request,
        count: count,
        to: to,
        within: within,
        by: by,
        name: name,
        scope: scope,
        cacheKey: cacheKey,
      },
      () =>
        typeof with_ === "string" && with_.startsWith(":")
          ? rbFSend(this, with_.slice(1))
          : (with_ as Block).call(this),
    );
  }
}

ActionController.RateLimiting = RateLimiting;
