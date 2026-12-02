import { ArgumentError } from "@blazetrails/activemodel";
import { eachValue, hashDelete } from "@blazetrails/ruby-compat/hash";
import type { PoolConfig } from "./pool-config.js";

export class PoolManager {
  private _roleToShardMapping: Record<string, Record<string, PoolConfig>>;

  constructor() {
    this._roleToShardMapping = new Proxy<Record<string, Record<string, PoolConfig>>>(
      {},
      {
        get: (h, k) => (h[k as string] ??= {}),
      },
    );
  }

  /** @missingRailsName roleToShardMapping — PERMANENT */
  get shardNames(): string[] {
    return [
      ...new Set(
        Object.values(this._roleToShardMapping).flatMap((shardMap) => Object.keys(shardMap)),
      ),
    ];
  }

  /** @missingRailsName roleToShardMapping — PERMANENT */
  get roleNames(): string[] {
    return Object.keys(this._roleToShardMapping);
  }

  poolConfigs(role?: string): PoolConfig[] {
    if (role != null) {
      return Object.values(this._roleToShardMapping[role]);
    }
    return Object.values(this._roleToShardMapping).flatMap((shardMap) => Object.values(shardMap));
  }

  /** @missingRailsName roleToShardMapping — PERMANENT */
  eachPoolConfig(role: string | null = null, block?: (poolConfig: PoolConfig) => void): unknown {
    if (role != null) {
      return eachValue(this._roleToShardMapping[role], block);
    } else {
      for (const shardMap of Object.values(this._roleToShardMapping)) {
        for (const pool of Object.values(shardMap)) block!(pool);
      }
      return this._roleToShardMapping;
    }
  }

  removeRole(role: string): Record<string, PoolConfig> | null {
    return hashDelete(this._roleToShardMapping, role);
  }

  removePoolConfig(role: string, shard: string): PoolConfig | null {
    return hashDelete(this._roleToShardMapping[role], shard);
  }

  getPoolConfig(role: string, shard: string): PoolConfig | undefined {
    return this._roleToShardMapping[role][shard];
  }

  setPoolConfig(role: string, shard: string, poolConfig: PoolConfig): void {
    if (!poolConfig) {
      throw new ArgumentError(
        `The \`poolConfig\` for the :${role} role and :${shard} shard was \`null\`. ` +
          `Please check your connection configuration for this role and shard and ensure a valid ` +
          `pool configuration is provided.`,
      );
    }
    this._roleToShardMapping[role][shard] = poolConfig;
  }
}
