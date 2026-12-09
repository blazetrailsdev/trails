import { Request } from "@blazetrails/rack";
import { hashClear } from "@blazetrails/ruby-compat/hash";
import { reopenable } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { Warden } from "../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface CommonHost {
  env: Record<string, unknown>;
  readonly request: Request;
  /** @internal */
  _request?: Request;
}

export const Common = {
  session(this: CommonHost): unknown {
    return this.env["rack.session"];
  },

  rawSession(this: CommonHost): unknown {
    return this.env["rack.session"];
  },

  get request(): Request {
    const host = this as unknown as CommonHost;
    return (host._request ??= new Request(host.env));
  },

  wardenCookies(this: CommonHost): Record<string, unknown> {
    warn("warden_cookies was never functional and is going to be removed in next versions");
    return (this.env["warden.cookies"] ??= {}) as Record<string, unknown>;
  },

  params(this: CommonHost): Record<string, unknown> {
    return this.request.params;
  },

  async resetSessionBang(this: CommonHost & { rawSession(): object }): Promise<unknown> {
    return await hashClear(this.rawSession());
  },
};

Object.defineProperty(Common, reopenable, {
  /** @noRailsEquivalent PERMANENT */
  value: true,
});

export const Mixins = { Common };
Warden.Mixins = Mixins;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Mixins, null, "Warden::Mixins"],
  [() => Common, null, "Warden::Mixins::Common"],
]);
