import { mattrAccessor } from "@blazetrails/activesupport";
import { Redis, type RedisOptions } from "@blazetrails/redis";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { classModule } from "@blazetrails/ruby-compat/include";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Kredis } from "./namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface Configurator {
  configFor(name: string): unknown;
  root(): Pathname | null;
}

const DEFAULT_REDIS_URL = "redis://127.0.0.1:6379/0";
const DEFAULT_REDIS_TIMEOUT = 1;

const connecting: Record<string, Promise<Redis>> = Object.create(null);

export class Connections {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly DEFAULT_REDIS_URL = DEFAULT_REDIS_URL;
  static readonly DEFAULT_REDIS_TIMEOUT = DEFAULT_REDIS_TIMEOUT;

  declare static connections: Record<string, Redis>;
  declare static configurator: Configurator;
  declare static connector: unknown;
  declare connections: Record<string, Redis>;
  declare configurator: Configurator;
  declare connector: unknown;

  static {
    mattrAccessor.call(this, "connections", { default: {} });
    mattrAccessor.call(this, "configurator");
    mattrAccessor.call(this, "connector", { default: (config: RedisOptions) => new Redis(config) });
  }

  async configuredFor(name: string): Promise<Redis> {
    return (this.connections[name] ||= await (connecting[name] ??= Kredis.instrument(
      "meta",
      { message: `Connected to ${name}` },
      async () => {
        if (this.configurator.root()!.join(`config/redis/${name}.ts`).isExist()) {
          return (await rbProcCall(
            this.connector,
            await this.configurator.configFor(`redis/${name}`),
          )) as Redis;
        } else if (name === "shared") {
          return new Redis({
            url: fetch(ENV, "REDIS_URL", DEFAULT_REDIS_URL),
            timeout: DEFAULT_REDIS_TIMEOUT,
          });
        } else {
          throw new RuntimeError(`No configuration found for ${name}`);
        }
      },
    ).finally(() => {
      delete connecting[name];
    })));
  }

  async clearAll(): Promise<void> {
    await Kredis.instrument("meta", { message: "Connections all cleared" }, async () => {
      for (const connection of Object.values(this.connections)) {
        if (Kredis.namespace != null) {
          const keys = await connection.keys(`${Kredis.namespace}:*`);
          if (keys.length > 0) await connection.del(keys);
        } else {
          await connection.flushdb();
        }
      }
    });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Connections, null, "Kredis::Connections"]]);
