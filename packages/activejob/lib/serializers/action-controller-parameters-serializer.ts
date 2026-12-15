import { withIndifferentAccess } from "@blazetrails/activesupport";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { TopLevel } from "@blazetrails/ruby-compat/classpath";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { ActiveJob, Serializers } from "../namespaces.js";
import { ObjectSerializer } from "./object-serializer.js";

export class ActionControllerParametersSerializer extends ObjectSerializer {
  serialize(argument: { toH(): Record<string, unknown> }): Record<string, unknown> {
    return ActiveJob.Arguments.serializeArgument(withIndifferentAccess(argument.toH())) as Record<
      string,
      unknown
    >;
  }

  deserialize(_hash: Record<string, unknown> | Map<string, unknown>): unknown {
    throw new NotImplementedError();
  }

  isSerialize(argument: unknown): boolean {
    return rbObjRespondTo(argument, "isPermitted") && rbObjRespondTo(argument, "toH");
  }

  klass(): unknown {
    if (constDefined(TopLevel, "ActionController::Parameters")) {
      return constGet(TopLevel, "ActionController::Parameters");
    }
    return null;
  }
}
Serializers.ActionControllerParametersSerializer = ActionControllerParametersSerializer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [
    () => ActionControllerParametersSerializer,
    null,
    "ActiveJob::Serializers::ActionControllerParametersSerializer",
  ],
]);
