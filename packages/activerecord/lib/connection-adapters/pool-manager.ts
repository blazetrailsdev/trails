import { ArgumentError } from "@blazetrails/activemodel";
import { eachValue, Hash, hashAset, hashDelete } from "@blazetrails/ruby-compat/hash";
import type { PoolConfig } from "./pool-config.js";

export class PoolManager {
  private _roleToShardMapping: Hash<string, Map<string | number, PoolConfig>>;

  constructor() {
    this._roleToShardMapping = new Hash((h, k) => hashAset(h, k, new Map()));
  }

  get shardNames(): (string | number)[] {
    return [
      ...new Set(
        [...this._roleToShardMapping.values()].flatMap((shardMap) => [...shardMap.keys()]),
      ),
    ];
  }

  get roleNames(): string[] {
    return [...this._roleToShardMapping.keys()];
  }

  poolConfigs(role?: string): PoolConfig[] {
    if (role != null) {
      return [...this._roleToShardMapping.get(role)!.values()];
    }
    return [...this._roleToShardMapping.values()].flatMap((shardMap) => [...shardMap.values()]);
  }

  /** @missingRailsName roleToShardMapping — PERMANENT */
  eachPoolConfig(role: string | null = null, block?: (poolConfig: PoolConfig) => void): unknown {
    if (role != null) {
      return eachValue(this._roleToShardMapping.get(role)!, block);
    } else {
      for (const shardMap of this._roleToShardMapping.values()) {
        for (const pool of shardMap.values()) block!(pool);
      }
      return this._roleToShardMapping;
    }
  }

  removeRole(role: string): Map<string | number, PoolConfig> | null {
    return hashDelete(this._roleToShardMapping, role) as Map<string | number, PoolConfig> | null;
  }

  removePoolConfig(role: string, shard: string | number): PoolConfig | null {
    return hashDelete(this._roleToShardMapping.get(role)!, shard);
  }

  getPoolConfig(role: string, shard: string | number): PoolConfig | undefined {
    return this._roleToShardMapping.get(role)!.get(shard);
  }

  setPoolConfig(role: string, shard: string | number, poolConfig: PoolConfig): void {
    if (!poolConfig) {
      throw new ArgumentError(
        `The \`poolConfig\` for the :${role} role and :${shard} shard was \`null\`. ` +
          `Please check your connection configuration for this role and shard and ensure a valid ` +
          `pool configuration is provided.`,
      );
    }
    this._roleToShardMapping.get(role)!.set(shard, poolConfig);
  }
}
