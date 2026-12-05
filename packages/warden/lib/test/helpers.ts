import { included } from "@blazetrails/ruby-compat/include";
import type { Proxy } from "../proxy.js";
import { Warden } from "../namespaces.js";

type Options = Record<string, unknown>;

export const Helpers = {
  loginAs(user: unknown, opts: Options = {}): void {
    Warden.onNextRequest!(async (proxy: Proxy) => {
      if (opts.event == null || opts.event === false) opts.event = "authentication";
      await proxy.setUser(user, opts);
    });
  },

  logout(...scopes: string[]): void {
    Warden.onNextRequest!(async (proxy: Proxy) => {
      await proxy.logout(...scopes);
    });
  },
};

Object.defineProperty(Helpers, included, {
  value: (_base: unknown) => {
    Warden.testModeBang!();
  },
});

export const Test: {
  WardenHelpers?: typeof import("./warden-helpers.js").WardenHelpers;
  Helpers?: typeof Helpers;
  Mock?: typeof import("./mock.js").Mock;
} = { Helpers };
Warden.Test = Test;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Test, null, "Warden::Test"],
  [() => Helpers, null, "Warden::Test::Helpers"],
]);
