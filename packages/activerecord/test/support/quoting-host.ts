import type { ValueType } from "@blazetrails/activemodel";
import { AbstractAdapter } from "../../lib/connection-adapters/abstract-adapter.js";
import type { QuotingDispatchHost } from "../../lib/connection-adapters/abstract/quoting.js";

export function quotingHost<T extends object>(overrides?: T): QuotingDispatchHost & T {
  return Object.assign(Object.create(AbstractAdapter.prototype), overrides);
}

export function columnFor<T extends { sqlType?: string | null }>(
  attrs: T,
): T & { fetchCastType(connection: unknown): ValueType } {
  return {
    ...attrs,
    fetchCastType: (connection: unknown) =>
      (connection as { lookupCastType(sqlType: string | null): ValueType }).lookupCastType(
        attrs.sqlType ?? null,
      ),
  };
}
