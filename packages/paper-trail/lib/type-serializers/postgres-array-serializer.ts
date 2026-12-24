import type { Array as OIDArray } from "@blazetrails/activerecord/connection-adapters/postgresql/oid/array.js";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";

export class PostgresArraySerializer {
  private readonly _subtype: OIDArray["subtype"];
  private readonly _delimiter: string;

  constructor(subtype: OIDArray["subtype"], delimiter: string) {
    this._subtype = subtype;
    this._delimiter = delimiter;
  }

  serialize(array: unknown): unknown {
    return array;
  }

  deserialize(array: unknown): unknown {
    if (typeof array === "string") return this.deserializeWithAr(array);
    else return array;
  }

  /** @internal */
  private deserializeWithAr(array: string): unknown {
    const klass = constGet(
      TopLevel,
      "ActiveRecord::ConnectionAdapters::PostgreSQL::OID::Array",
    ) as typeof OIDArray;
    return new klass(this._subtype, this._delimiter).deserialize(array);
  }
}
