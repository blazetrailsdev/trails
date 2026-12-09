import { delegate } from "@blazetrails/activesupport";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import { Rememberable } from "../controllers/rememberable.js";
import { SignInOut } from "../controllers/sign-in-out.js";
import { Devise } from "../namespaces.js";
import "../trails/warden-compat.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Proxy extends Rememberable, Included<typeof SignInOut> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Proxy {
  readonly warden: WardenProxy;
  declare cookies: WardenProxy["cookies"];
  declare request: WardenProxy["request"];

  static {
    include(this, Rememberable);
    include(this, SignInOut);
    delegate.call(this.prototype, "cookies", "request", { to: "warden" });
  }

  constructor(warden: WardenProxy) {
    this.warden = warden;
  }

  get session(): object {
    return this.warden.request.session;
  }
}

Devise.Hooks.Proxy = Proxy;
