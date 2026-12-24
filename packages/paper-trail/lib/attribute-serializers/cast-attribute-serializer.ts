import type { Base } from "@blazetrails/activerecord";
import { Value } from "@blazetrails/activerecord/type/time.js";
import { rbObjIvarGet, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { AttributeSerializerFactory } from "./attribute-serializer-factory.js";

export class CastAttributeSerializer {
  private readonly _klass: typeof Base;
  private _definedEnums?: Record<string, unknown>;

  constructor(klass: typeof Base) {
    this._klass = klass;
  }

  /** @internal */
  private definedEnums(): Record<string, unknown> {
    return (this._definedEnums ??= rbObjRespondTo(this._klass, "definedEnums")
      ? this._klass.definedEnums
      : {});
  }

  /** @internal */
  deserialize(attr: string, val: unknown): unknown {
    if (Object.hasOwn(this.definedEnums(), attr) && typeof val === "string") {
      return val;
    } else if (val instanceof Value) {
      return rbObjIvarGet(val, "@time");
    } else {
      return AttributeSerializerFactory.for(this._klass, attr).deserialize(val);
    }
  }

  /** @internal */
  serialize(attr: string, val: unknown): unknown {
    return AttributeSerializerFactory.for(this._klass, attr).serialize(val);
  }
}
