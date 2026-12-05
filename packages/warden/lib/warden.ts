import { extend, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Manager } from "./manager.js";
import { Warden } from "./namespaces.js";
import type { Proxy } from "./proxy.js";
import { WardenHelpers } from "./test/warden-helpers.js";

export class NotAuthenticated extends StandardError {}

export function testModeBang(): boolean {
  if (!rbObjIsKindOf(Warden, WardenHelpers)) {
    extend(Warden, WardenHelpers);
    Manager.onRequest(async (proxy: Proxy) => {
      if (!proxy.isAssetRequest()) {
        let blk;
        while ((blk = Warden._onNextRequest!().shift())) {
          await rbProcCall(blk, proxy);
        }
      }
    });
  }
  return true;
}

Warden.NotAuthenticated = NotAuthenticated;
Warden.testModeBang = testModeBang;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => NotAuthenticated, null, "Warden::NotAuthenticated"]]);
