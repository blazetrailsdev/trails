import type { AbstractAdapter as DatabaseAdapter } from "../connection-adapters/abstract-adapter.js";
import { objRespondToMissing, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { ExecutionStrategy } from "./execution-strategy.js";

export class DefaultStrategy extends ExecutionStrategy {
  async methodMissing(method: string, ...args: unknown[]): Promise<unknown> {
    const conn = (await this.connection) as unknown as Record<string, unknown>;
    return (conn[method] as (...a: unknown[]) => unknown).apply(conn, args);
  }

  respondToMissing(method: string, includePrivate = false): boolean {
    let connection: unknown = this.connection;
    if (connection instanceof Promise) {
      const checkout = connection;
      new Thread(() => checkout);
      const pool = this.migration.connectionPool;
      connection = pool.activeConnection ?? pool.dbConfig.adapterClass().prototype;
    }
    return rbObjRespondTo(connection, method) || objRespondToMissing(this, method, includePrivate);
  }

  protected get connection(): DatabaseAdapter | Promise<DatabaseAdapter> {
    return this.migration.connection;
  }
}
