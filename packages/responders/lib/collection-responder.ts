import { rbObjClass, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Responders } from "./namespaces.js";

interface CollectionResponderHost {
  options: Record<string, unknown>;
  resources: unknown[];
}

export const CollectionResponder = {
  /** @internal */
  navigationLocation(this: CollectionResponderHost): unknown {
    const location = this.options.location;
    if (location != null && location !== false) return location;

    const klass = rbObjClass(this.resources.at(-1) ?? null);
    if (rbObjRespondTo(klass, "modelName")) {
      return [
        ...this.resources.slice(0, -1),
        Symbol.for((klass as unknown as { modelName: { routeKey: string } }).modelName.routeKey),
      ];
    } else {
      return this.resources;
    }
  },
};

Responders.CollectionResponder = CollectionResponder;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CollectionResponder, null, "Responders::CollectionResponder"]]);
