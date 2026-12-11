import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { Serializers } from "../namespaces.js";
import { ObjectSerializer } from "./object-serializer.js";

export class BigDecimalSerializer extends ObjectSerializer {
  serialize(bigDecimal: BigDecimal): Record<string, unknown> {
    return super.serialize({ value: bigDecimal.toString() });
  }

  deserialize(hash: Record<string, unknown> | Map<string, unknown>): BigDecimal {
    return new BigDecimal(hashAref(hash, "value") as string);
  }

  klass(): typeof BigDecimal {
    return BigDecimal;
  }
}
Serializers.BigDecimalSerializer = BigDecimalSerializer;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => BigDecimalSerializer, null, "ActiveJob::Serializers::BigDecimalSerializer"],
]);
