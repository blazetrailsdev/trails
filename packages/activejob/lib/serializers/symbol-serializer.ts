import { hashAref } from "@blazetrails/ruby-compat/hash";
import { rbCSymbol } from "@blazetrails/ruby-compat/object";
import { Serializers } from "../namespaces.js";
import { ObjectSerializer } from "./object-serializer.js";

export class SymbolSerializer extends ObjectSerializer {
  serialize(argument: symbol): Record<string, unknown> {
    return super.serialize({ value: argument.description });
  }

  deserialize(argument: Record<string, unknown> | Map<string, unknown>): symbol {
    return Symbol.for(hashAref(argument, "value") as string);
  }

  klass(): typeof rbCSymbol {
    return rbCSymbol;
  }
}
Serializers.SymbolSerializer = SymbolSerializer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SymbolSerializer, null, "ActiveJob::Serializers::SymbolSerializer"]]);
