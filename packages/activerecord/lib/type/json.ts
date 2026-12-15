import { Mutable, ValueType } from "@blazetrails/activemodel";
import { include } from "@blazetrails/activesupport";

import { ActiveSupport, ActiveSupportJSON } from "@blazetrails/activesupport";
import { Encoding } from "@blazetrails/activesupport/json/encoding";
import { StringKeyedHashAccessor } from "../store.js";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include` (activerecord/lib/active_record/type/json.rb:6); the class/interface merge is how `include()` surfaces on the type side.
export class Json extends ValueType<unknown> {
  override type(): string {
    return "json";
  }

  accessor(): typeof StringKeyedHashAccessor {
    return StringKeyedHashAccessor;
  }

  deserialize(value: unknown): unknown {
    if (typeof value !== "string") return value;
    try {
      return ActiveSupportJSON.decode(value);
    } catch (e) {
      if (!(e instanceof ActiveSupportJSON.parseError())) throw e;
      ActiveSupport.errorReporter.report(e, { source: "application.active_record" });
      return null;
    }
  }

  serialize(value: unknown): string | null {
    if (value != null) return Encoding.encodeWithoutEscape(value);
    return null;
  }

  override isChangedInPlace(rawOldValue: unknown, newValue: unknown): boolean {
    return !rbEqual(this.deserialize(rawOldValue), newValue);
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging -- the merge carries `include ActiveModel::Type::Helpers::Mutable`'s members onto the class; it declares none of its own.
export interface Json extends Mutable {}

include(Json, Mutable);
