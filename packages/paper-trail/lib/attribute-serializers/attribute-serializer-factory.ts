import type { Base } from "@blazetrails/activerecord";
import type { Array as OIDArray } from "@blazetrails/activerecord/connection-adapters/postgresql/oid/array.js";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { PostgresArraySerializer } from "../type-serializers/postgres-array-serializer.js";

type ActiveRecordSerializer = ReturnType<typeof Base.typeForAttribute>;

export const AttributeSerializerFactory = {
  for(klass: typeof Base, attr: string): ActiveRecordSerializer | PostgresArraySerializer {
    const activeRecordSerializer = klass.typeForAttribute(attr);
    if (isArPgArray(activeRecordSerializer)) {
      return new PostgresArraySerializer(
        activeRecordSerializer.subtype,
        activeRecordSerializer.delimiter,
      );
    } else {
      return activeRecordSerializer;
    }
  },
};

/** @internal */
function isArPgArray(obj: unknown): obj is OIDArray {
  if (constDefined(TopLevel, "ActiveRecord::ConnectionAdapters::PostgreSQL::OID::Array")) {
    return (
      (obj as object | null)?.constructor ===
      constGet(TopLevel, "ActiveRecord::ConnectionAdapters::PostgreSQL::OID::Array")
    );
  } else {
    return false;
  }
}
