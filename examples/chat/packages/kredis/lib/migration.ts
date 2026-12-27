import { delegate, isPresent } from "@blazetrails/activesupport";
import type { Redis } from "@blazetrails/redis";
import type { MultiConnection } from "@blazetrails/redis/pipeline";
import { rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Kredis } from "./namespaces.js";

const SCAN_BATCH_SIZE = 1_000;

type Yielded = (key: string, ...ids: (number | bigint)[]) => unknown;

export class Migration {
  declare static migrateAll: Migration["migrateAll"];
  declare static migrate: Migration["migrate"];
  declare static deleteAll: Migration["deleteAll"];

  static readonly SCAN_BATCH_SIZE = SCAN_BATCH_SIZE;

  static {
    delegate.call(this, "migrateAll", "migrate", "deleteAll", { to: "new" });
  }

  /** @internal */
  declare _redis: Redis;
  /** @internal */
  declare _copySha: string;

  protected constructor() {}

  static async new<T extends Migration>(
    this: { prototype: T },
    config: string = "shared",
  ): Promise<T> {
    const migration = rbClassNewInstance(this);
    migration._redis = await Kredis.configuredFor(config);
    migration._copySha = (await migration._redis.script(
      "load",
      "redis.call('SETNX', KEYS[2], redis.call('GET', KEYS[1])); return 1;",
    )) as string;
    return migration;
  }

  migrateAll(keyPattern: string, block: Yielded): Promise<void> {
    return this.eachKeyBatchMatching(keyPattern, async (keys, pipeline) => {
      for (const key of keys) {
        const ids = (key.match(/\d+/g) ?? []).map((id) => toI(id));
        await this.migrate({ from: key, to: await block(key, ...ids), pipeline });
      }
    });
  }

  migrate({
    from,
    to,
    pipeline = null,
  }: {
    from: string;
    to: unknown;
    pipeline?: MultiConnection | null;
  }): Promise<unknown> {
    const namespacedTo = Kredis.namespacedKey(to as string);

    if (isPresent(to) && from !== namespacedTo) {
      return this.logMigration(`Migrating key ${from} to ${namespacedTo}`, () =>
        ((pipeline as Redis | null) ?? this._redis).evalsha(this._copySha, {
          keys: [from, namespacedTo],
        }),
      );
    } else {
      return this.logMigration(
        `Skipping blank/unaltered migration key ${from} → ${to ?? ""}`,
        async () => {},
      );
    }
  }

  deleteAll(...keyPatterns: string[]): Promise<unknown> {
    return this.logMigration(`DELETE ALL ${rbInspect(keyPatterns)}`, async () => {
      if (keyPatterns.length > 1) {
        return this._redis.del(...keyPatterns);
      } else {
        return this.eachKeyBatchMatching(keyPatterns[0], (keys, pipeline) => pipeline.del(...keys));
      }
    });
  }

  /** @internal */
  async eachKeyBatchMatching(
    keyPattern: string,
    block: (keys: string[], pipeline: MultiConnection) => unknown,
  ): Promise<void> {
    let cursor = "0";
    let keys: string[];
    do {
      [cursor, keys] = await this._redis.scan(cursor, {
        match: keyPattern,
        count: SCAN_BATCH_SIZE,
      });
      await this._redis.multi((pipeline: MultiConnection) => block(keys, pipeline));
    } while (cursor !== "0");
  }

  /** @internal */
  logMigration(message: string, block: () => Promise<unknown>): Promise<unknown> {
    return Kredis.instrument("migration", { message }, block);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Migration, null, "Kredis::Migration"]]);
