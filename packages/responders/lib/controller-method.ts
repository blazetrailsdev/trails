import { ActionController } from "@blazetrails/actionpack";
import { camelize, onLoad } from "@blazetrails/activesupport";
import { extend, include, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { isPlainHash, rbCModule } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Responders } from "./namespaces.js";

type Responder = abstract new (...args: never[]) => object;

interface ControllerMethodHost {
  responder: Responder;
}

export const ControllerMethod = {
  responders(this: ControllerMethodHost, ...responders: (string | object)[]): void {
    this.responder = responders.reduce<Responder>(
      (klass, responder) => {
        if (!isPlainHash(responder) && !rbObjIsKindOf(responder, rbCModule)) {
          if (typeof responder === "string") {
            responder = constGet(Responders, `${camelize(responder)}Responder`) as object;
          } else {
            throw new RuntimeError("responder has to be a string, a symbol or a module");
          }
        }

        include(klass, responder as object);

        return klass;
      },
      class extends this.responder {},
    );
  },
};

Responders.ControllerMethod = ControllerMethod;

declare module "@blazetrails/actionpack" {
  namespace ActionController {
    namespace Base {
      function responders(...responders: (string | object)[]): void;
    }
  }
}

onLoad("action_controller_base", function () {
  extend(ActionController.Base, ControllerMethod);
});

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ControllerMethod, null, "Responders::ControllerMethod"]]);
