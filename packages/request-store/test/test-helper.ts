import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { RequestStore } from "../lib/request-store.js";

export class RackApp {
  lastValue?: unknown;
  storeActive?: boolean;

  async call(env: RackEnv): Promise<RackResponse> {
    RequestStore.store.foo ??= 0;
    (RequestStore.store.foo as number) += 1;
    this.lastValue = RequestStore.store.foo;
    this.storeActive = RequestStore.isActive();
    if (env.error) throw new RuntimeError("FAIL");

    return [200, {}, ["response"]];
  }
}

export class RackAppWithConstResponse {
  static readonly RESPONSE: RackResponse = [200, {}, ["response"]];

  lastValue?: unknown;
  storeActive?: boolean;

  async call(env: RackEnv): Promise<RackResponse> {
    RequestStore.store.foo ??= 0;
    (RequestStore.store.foo as number) += 1;
    this.lastValue = RequestStore.store.foo;
    this.storeActive = RequestStore.isActive();
    if (env.error) throw new RuntimeError("FAIL");

    return RackAppWithConstResponse.RESPONSE;
  }
}
