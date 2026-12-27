import { extend, include, mattrAccessor, Notifications } from "@blazetrails/activesupport";
import type { Redis } from "@blazetrails/redis";
import { Attributes } from "./attributes.js";
import { Connections } from "./connections.js";
import { DefaultValues } from "./default-values.js";
import { LogSubscriber } from "./log-subscriber.js";
import { Migration } from "./migration.js";
import { Namespace } from "./namespace.js";
import { Kredis } from "./namespaces.js";
import { Trailtie } from "./trailtie.js";
import { TypeCasting } from "./type-casting.js";
import { Boolean } from "./type/boolean.js";
import { DateTime } from "./type/datetime.js";
import { Json } from "./type/json.js";
import { Types } from "./types.js";
import { VERSION } from "./version.js";

export type { KredisModule } from "./namespaces.js";
export {
  Attributes,
  Connections,
  DefaultValues,
  Kredis,
  LogSubscriber,
  Migration,
  Namespace,
  Trailtie,
  TypeCasting,
  Types,
  VERSION,
};

export function redis({ config = "shared" }: { config?: string } = {}): Promise<Redis> {
  return Kredis.configuredFor(config);
}

export function instrument<T>(
  channel: string,
  options: Record<string, unknown>,
  block?: () => T,
): T extends undefined ? void : T {
  return Notifications.instrument(`${channel}.kredis`, { ...options }, block);
}

Object.assign(Kredis, {
  VERSION,
  Connections,
  LogSubscriber,
  Namespace,
  Type: { Boolean, DateTime, Json },
  TypeCasting,
  DefaultValues,
  Types,
  Attributes,
  Migration,
  Trailtie,
  redis,
  instrument,
});

include(Kredis, Connections);
include(Kredis, Namespace);
include(Kredis, TypeCasting);
include(Kredis, Types);
extend(Kredis, Kredis);

mattrAccessor.call(Kredis, "logger");
