import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";

export interface ResolveValue {
  resolveValue(record: unknown, value: unknown): unknown;
}

/** @perf 10% — PERMANENT */
export function resolveValue(record: unknown, value: unknown): unknown {
  if (value === null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "function") {
    if (value.length === 0) {
      return (value as () => unknown)();
    } else {
      return (value as (record: unknown) => unknown)(record);
    }
  } else if (isSymbol(value)) {
    return rbFSend(record, symbolToS(value));
  } else {
    if (rbObjRespondTo(value, "call")) {
      return (value as { call(record: unknown): unknown }).call(record);
    } else {
      return value;
    }
  }
}

export const ResolveValue = { resolveValue };
