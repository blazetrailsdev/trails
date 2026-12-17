import { Attribute } from "@blazetrails/activemodel";
import {
  any,
  NotificationEvent as Event,
  StructuredEventSubscriber as BaseStructuredEventSubscriber,
} from "@blazetrails/activesupport";
import { eachWithIndex } from "@blazetrails/ruby-compat/enumerable";
import { round } from "@blazetrails/ruby-compat/numeric";
import {
  rbModName,
  rbObjAsString,
  rbObjRespondTo,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import { ActiveRecord } from "./namespaces.js";
import type { AssociationReflection } from "./reflection.js";

export class StructuredEventSubscriber extends BaseStructuredEventSubscriber {
  static readonly IGNORE_PAYLOAD_NAMES = ["SCHEMA", "EXPLAIN"];

  strictLoadingViolation(event: Event): unknown {
    const owner = event.payload.owner as new () => unknown;
    const reflection = event.payload.reflection as AssociationReflection;

    return this.emitDebugEvent("active_record.strict_loading_violation", {
      owner: rbModName(owner),
      class: reflection.isPolymorphic() ? null : rbModName(reflection.klass),
      name: reflection.name,
    });
  }

  static {
    this.debugOnly("strict_loading_violation");
  }

  sql(event: Event): unknown {
    const payload = event.payload as Event["payload"] & { binds?: unknown[] | null };

    if (StructuredEventSubscriber.IGNORE_PAYLOAD_NAMES.includes(payload.name as string)) {
      return null;
    }

    let binds: [string | null, unknown][] | null = null;

    if (payload.binds != null && any(payload.binds)) {
      const castedParams = this._typeCastedBinds(payload.type_casted_binds);

      binds = [];
      eachWithIndex(payload.binds, (attr, i) => {
        const attributeName: string | null = rbObjRespondTo(attr, "name")
          ? (attr as { name: string }).name
          : rbObjRespondTo(attr, "get") && rbObjRespondTo((attr as unknown[])[i], "name")
            ? (attr as { name: string }[])[i].name
            : null;

        const filteredParams = this._filter(attributeName, castedParams[i]);

        binds!.push(this._renderBind(attr, filteredParams));
      });
    }

    return this.emitDebugEvent("active_record.sql", {
      async: payload.async,
      name: payload.name,
      sql: payload.sql,
      cached: payload.cached,
      lockWait: payload.lock_wait,
      binds,
      durationMs: round(event.duration, 2),
    });
  }

  static {
    this.debugOnly("sql");
  }

  /** @internal */
  private _typeCastedBinds(castedBinds: unknown): unknown[] {
    return (
      rbObjRespondTo(castedBinds, "call") ? rbProcCall(castedBinds) : castedBinds
    ) as unknown[];
  }

  /** @internal */
  private _renderBind(attr: unknown, value: unknown): [string | null, unknown] {
    if (attr instanceof Attribute) {
      if (attr.type!.isBinary() && rtest(attr.value())) {
        value = `<${rbStrBytesize(rbObjAsString(attr.valueForDatabase))} bytes of binary data>`;
      }
    } else if (Array.isArray(attr)) {
      attr = attr[0] ?? null;
    } else {
      attr = null;
    }

    return [(attr as { name?: string } | null)?.name ?? null, value];
  }

  /** @internal */
  private _filter(name: string | null, value: unknown): unknown {
    return ActiveRecord.Base.inspectionFilter().filterParam(name as string, value);
  }
}

StructuredEventSubscriber.attachTo("active_record");
