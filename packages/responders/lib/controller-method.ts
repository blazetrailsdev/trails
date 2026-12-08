import { ActionController } from "@blazetrails/actionpack";
import { camelize, onLoad } from "@blazetrails/activesupport";
import { extend, include } from "@blazetrails/ruby-compat/include";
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
        if (
          (typeof responder !== "object" || responder === null) &&
          typeof responder !== "function"
        ) {
          if (typeof responder === "string") {
            responder = constGet(Responders, `${camelize(responder)}Responder`) as object;
          } else {
            throw new RuntimeError("responder has to be a string, a symbol or a module");
          }
        }

        include(klass, responder);

        return klass;
      },
      class extends this.responder {},
    );
  },
};

Responders.ControllerMethod = ControllerMethod;

onLoad("action_controller_base", function () {
  extend(ActionController.Base, ControllerMethod);
});

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ControllerMethod, null, "Responders::ControllerMethod"]]);
