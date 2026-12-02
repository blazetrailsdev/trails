import { toEnum } from "@blazetrails/ruby-compat/enumerator";
import { Connections as SolidCacheConnections } from "../connections.js";
import type { StoreHost } from "../store.js";

type Failsafe = { failsafe: string; failsafeReturning?: unknown };

export const Connections = {
  withEachConnection(
    this: StoreHost,
    { async = false }: { async?: boolean } = {},
    block?: () => unknown,
  ): unknown {
    if (!block) return toEnum(this, "withEachConnection");

    return this.connections().withEach(() => this.execute(async, block));
  },

  connections(this: StoreHost): ReturnType<typeof SolidCacheConnections.fromConfig> {
    return (this._connections ??= SolidCacheConnections.fromConfig(this.shardOptions));
  },

  /** @internal */
  setupBang(this: StoreHost): void {
    this.connections();
  },

  /** @internal */
  withConnectionFor<T>(
    this: StoreHost,
    key: unknown,
    { async = false }: { async?: boolean } = {},
    block: () => T,
  ): unknown {
    return this.connections().withConnectionFor(key, () => this.execute(async, block));
  },

  /** @internal */
  withConnection<T>(
    this: StoreHost,
    name: string,
    { async = false }: { async?: boolean } = {},
    block: () => T,
  ): unknown {
    return this.connections().with(name, () => this.execute(async, block));
  },

  /** @internal */
  groupByConnection(this: StoreHost, keys: unknown[]): Map<string, unknown[]> {
    return this.connections().assign(keys);
  },

  /** @internal */
  connectionNames(this: StoreHost): string[] {
    return this.connections().names;
  },

  /** @internal */
  async readingKey(
    this: StoreHost,
    key: Uint8Array,
    { failsafe, failsafeReturning = null }: Failsafe,
    block: () => unknown,
  ): Promise<unknown> {
    return await this.failsafe(failsafe, { returning: failsafeReturning }, () =>
      this.withConnectionFor(key, undefined, block),
    );
  },

  /** @internal */
  async readingKeys(
    this: StoreHost,
    keys: unknown[],
    { failsafe, failsafeReturning = null }: Failsafe,
    block: (groupedKeys: unknown[]) => unknown,
  ): Promise<unknown[]> {
    const results: unknown[] = [];
    for (const [connection, groupedKeys] of this.groupByConnection(keys)) {
      results.push(
        await this.failsafe(failsafe, { returning: failsafeReturning }, () =>
          this.withConnection(connection, undefined, () => block(groupedKeys)),
        ),
      );
    }
    return results;
  },

  /** @internal */
  async writingKey(
    this: StoreHost,
    key: Uint8Array,
    { failsafe, failsafeReturning = null }: Failsafe,
    block: () => unknown,
  ): Promise<unknown> {
    return await this.failsafe(failsafe, { returning: failsafeReturning }, () =>
      this.withConnectionFor(key, undefined, block),
    );
  },

  /** @internal */
  async writingKeys(
    this: StoreHost,
    entries: unknown[],
    { failsafe, failsafeReturning = null }: Failsafe,
    block: (groupedEntries: unknown[]) => unknown,
  ): Promise<unknown[]> {
    const results: unknown[] = [];
    for (const [connection, groupedEntries] of this.groupByConnection(entries)) {
      results.push(
        await this.failsafe(failsafe, { returning: failsafeReturning }, () =>
          this.withConnection(connection, undefined, () => block(groupedEntries)),
        ),
      );
    }
    return results;
  },

  /** @internal */
  async writingAll(
    this: StoreHost,
    { failsafe, failsafeReturning = null }: Failsafe,
    block: () => unknown,
  ): Promise<unknown> {
    const results: unknown[] = [];
    for (const connection of this.connectionNames()) {
      results.push(
        await this.failsafe(failsafe, { returning: failsafeReturning }, () =>
          this.withConnection(connection, undefined, block),
        ),
      );
    }
    return results[0];
  },
};
