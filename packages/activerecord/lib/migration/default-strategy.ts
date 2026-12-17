import type { AbstractAdapter as DatabaseAdapter } from "../connection-adapters/abstract-adapter.js";
import { rbModMethodDefined, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { ExecutionStrategy } from "./execution-strategy.js";

export class DefaultStrategy extends ExecutionStrategy {
  async methodMissing(method: string, ...args: unknown[]): Promise<unknown> {
    const conn = (await this.connection) as unknown as Record<string, unknown>;
    return (conn[method] as (...a: unknown[]) => unknown).apply(conn, args);
  }

  /** @inventedArm if — PERMANENT */
  respondToMissing(method: string, _includePrivate = false): boolean {
    const connection = this.connection;
    if (connection instanceof Promise) {
      new Thread(() => connection);
      return rbModMethodDefined(this.migration.connectionPool.dbConfig.adapterClass(), method);
    }
    return rbObjRespondTo(connection, method);
  }

  protected get connection(): DatabaseAdapter | Promise<DatabaseAdapter> {
    return this.migration.connection;
  }
}
