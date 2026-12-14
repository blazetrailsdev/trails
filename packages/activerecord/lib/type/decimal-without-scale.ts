import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { BigIntegerType } from "@blazetrails/activemodel";

export class DecimalWithoutScale extends BigIntegerType {
  override type(): string {
    return "decimal";
  }

  override typeCastForSchema(value: unknown): string {
    return rbInspect(rbObjAsString(value));
  }
}
