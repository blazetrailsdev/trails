import { extend, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Manager } from "./manager.js";
import { Warden } from "./namespaces.js";
import type { Proxy } from "./proxy.js";

export class NotAuthenticated extends StandardError {}

export function testModeBang(): boolean {
  if (!rbObjIsKindOf(Warden, Warden.Test.WardenHelpers!)) {
    extend(Warden, Warden.Test.WardenHelpers!);
    Manager.onRequest((proxy: Proxy) => {
      if (!proxy.isAssetRequest()) {
        let blk;
        while ((blk = Warden._onNextRequest!().shift())) {
          rbProcCall(blk, proxy);
        }
      }
    });
  }
  return true;
}

Warden.NotAuthenticated = NotAuthenticated;
Warden.testModeBang = testModeBang;
