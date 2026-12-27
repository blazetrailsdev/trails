import type { SQLite3 } from "@blazetrails/sqlite3";

/** Answers with expo-sqlite's methods, which the playground calls, from a database on disk. */
export function expoShim(db: InstanceType<typeof SQLite3.Database>) {
  const all = async (sql: string, params: unknown[] = []) =>
    (await db.execute(sql, params)) as Record<string, unknown>[];
  return {
    getAllAsync: all,
    getFirstAsync: async (sql: string, params?: unknown[]) => (await all(sql, params))[0] ?? null,
    runAsync: async (sql: string, params?: unknown[]) => all(sql, params),
    execAsync: async (sql: string) => {
      await db.executeBatch(sql);
    },
  };
}
