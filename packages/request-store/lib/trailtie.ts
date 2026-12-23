import { constDefined, constSet } from "@blazetrails/ruby-compat/include";
import { RequestId } from "@blazetrails/actionpack";
import { Reloader as ActionDispatchReloader } from "@blazetrails/actionpack/action-dispatch";
import { Reloader } from "@blazetrails/activesupport";
import { MethodOverride } from "@blazetrails/rack";
import { TopLevel, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Trailtie as BaseTrailtie } from "@blazetrails/trailties/trailtie";
import type { Application } from "@blazetrails/trailties";
import { Middleware } from "./middleware.js";
import { RequestStore } from "./request-store.js";

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.initializer("request_store.insert_middleware", (app: Application) => {
      if (constDefined(TopLevel.ActionDispatch!, "RequestId")) {
        app.config.middleware.insertAfter(RequestId, Middleware);
      } else {
        app.config.middleware.insertAfter(MethodOverride, Middleware);
      }

      if (
        constDefined(TopLevel.ActiveSupport!, "Reloader") &&
        rbObjRespondTo(Reloader, "toComplete")
      ) {
        Reloader.toComplete(() => {
          RequestStore.clearBang();
        });
      } else if (
        constDefined(TopLevel.ActionDispatch!, "Reloader") &&
        rbObjRespondTo(ActionDispatchReloader, "toCleanup")
      ) {
        (ActionDispatchReloader as unknown as { toCleanup(block: () => void): void }).toCleanup(
          () => {
            RequestStore.clearBang();
          },
        );
      }
    });
  }
}
constSet(RequestStore, "Trailtie", Trailtie);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Trailtie, null, "RequestStore::Trailtie"]]);
