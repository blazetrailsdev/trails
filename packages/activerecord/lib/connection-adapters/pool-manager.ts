import { ArgumentError } from "@blazetrails/activemodel";
import { eachValue, hashDelete } from "@blazetrails/ruby-compat/hash";
import type { PoolConfig } from "./pool-config.js";

export class PoolManager {
  private _roleToShardMapping: Record<string, Map<string | number, PoolConfig>>;

  constructor() {
    this._roleToShardMapping = new Proxy<Record<string, Map<string | number, PoolConfig>>>(
      {},
      {
        get: (h, k) => (h[k as string] ??= new Map()),
      },
    );
  }

  get shardNames(): (string | number)[] {
    return [
      ...new Set(
        Object.values(this._roleToShardMapping).flatMap((shardMap) => [...shardMap.keys()]),
      ),
    ];
  }

  get roleNames(): string[] {
    return Object.keys(this._roleToShardMapping);
  }

  poolConfigs(role?: string): PoolConfig[] {
    if (role != null) {
      return [...this._roleToShardMapping[role].values()];
    }
    return Object.values(this._roleToShardMapping).flatMap((shardMap) => [...shardMap.values()]);
  }

  /** @missingRailsName roleToShardMapping — PERMANENT */
  eachPoolConfig(role: string | null = null, block?: (poolConfig: PoolConfig) => void): unknown {
    if (role != null) {
      return eachValue(this._roleToShardMapping[role], block);
    } else {
      for (const shardMap of Object.values(this._roleToShardMapping)) {
        for (const pool of shardMap.values()) block!(pool);
      }
      return this._roleToShardMapping;
    }
  }

  removeRole(role: string): Map<string | number, PoolConfig> | null {
    return hashDelete(this._roleToShardMapping, role);
  }

  removePoolConfig(role: string, shard: string | number): PoolConfig | null {
    return hashDelete(this._roleToShardMapping[role], shard);
  }

  getPoolConfig(role: string, shard: string | number): PoolConfig | undefined {
    return this._roleToShardMapping[role].get(shard);
  }

  setPoolConfig(role: string, shard: string | number, poolConfig: PoolConfig): void {
    if (!poolConfig) {
      throw new ArgumentError(
        `The \`poolConfig\` for the :${role} role and :${shard} shard was \`null\`. ` +
          `Please check your connection configuration for this role and shard and ensure a valid ` +
          `pool configuration is provided.`,
      );
    }
    this._roleToShardMapping[role].set(shard, poolConfig);
  }
}
