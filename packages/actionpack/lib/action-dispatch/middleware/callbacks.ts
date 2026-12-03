import { throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import {
  Callbacks as ASCallbacks,
  include,
  type FilterListEntry,
  type Extended,
  type Included,
} from "@blazetrails/activesupport";
import type { RackApp, RackEnv, RackResponse } from "@blazetrails/rack";

export class Callbacks {
  declare static defineCallbacks: Extended<typeof ASCallbacks.ClassMethods>["defineCallbacks"];
  declare static setCallback: Extended<typeof ASCallbacks.ClassMethods>["setCallback"];
  declare runCallbacks: Included<typeof ASCallbacks>["runCallbacks"];

  private app: RackApp | { call: RackApp };

  constructor(app: RackApp | { call: RackApp }) {
    this.app = app;
  }

  static before(...args: FilterListEntry[]): unknown[] {
    return this.setCallback("call", "before", ...args);
  }

  static after(...args: FilterListEntry[]): unknown[] {
    return this.setCallback("call", "after", ...args);
  }

  async call(env: RackEnv): Promise<RackResponse> {
    let result: RackResponse | undefined;
    let error: unknown = null;
    await this.runCallbacks("call", async () => {
      try {
        result = await (rbProcCall(this.app, env) as Promise<RackResponse>);
      } catch (e) {
        if (throwDataP(e)) throw e;
        if (e instanceof Exception && !(e instanceof StandardError)) throw e;
        error = e;
      }
    });
    if (error) throw error;
    return result!;
  }
}

include(Callbacks, ASCallbacks);

Callbacks.defineCallbacks("call");
