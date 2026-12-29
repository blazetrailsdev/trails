import type { Connections } from "./connections.js";
import type { Namespace } from "./namespace.js";
import type { TypeCasting } from "./type-casting.js";
import type { Types } from "./types.js";
import type { BroadcastLogger, Logger } from "@blazetrails/activesupport";
import type { Redis } from "@blazetrails/redis";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export interface KredisModule extends Connections, Namespace, TypeCasting, Types {
  name: string;
  logger: Logger | BroadcastLogger | null;
  redis(options?: { config?: string }): Promise<Redis>;
  instrument<T>(
    channel: string,
    options: Record<string, unknown>,
    block?: () => T,
  ): T extends undefined ? void : T;
  VERSION: string;
  Connections: typeof Connections;
  LogSubscriber: typeof import("./log-subscriber.js").LogSubscriber;
  Namespace: typeof Namespace;
  Type: {
    Boolean: typeof import("./type/boolean.js").Boolean;
    DateTime: typeof import("./type/datetime.js").DateTime;
    Json: typeof import("./type/json.js").Json;
  };
  TypeCasting: typeof TypeCasting;
  DefaultValues: typeof import("./default-values.js").DefaultValues;
  Types: typeof Types;
  Attributes: typeof import("./attributes.js").Attributes;
  Migration: typeof import("./migration.js").Migration;
  Trailtie: typeof import("./trailtie.js").Trailtie;
}

export const Kredis = { name: "Kredis" } as KredisModule;

constSet(TopLevel, "Kredis", Kredis);
