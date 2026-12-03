import type { Params, Request, Shape } from "./sqlite-worker.ts";

export type Storage = "opfs" | "holder" | "starter" | "memory";

type Result = { rows: unknown[]; changes: number; lastInsertRowId: number };

const ASK_TIMEOUT = 2000;

function connect(worker: Worker) {
  let asked = 0;
  const answers = new Map<number, [(value: unknown) => void, (e: Error) => void]>();
  worker.onmessage = (event: MessageEvent<{ id: number; value?: unknown; error?: string }>) => {
    const { id, value, error } = event.data;
    const [resolve, reject] = answers.get(id)!;
    answers.delete(id);
    if (error === undefined) resolve(value);
    else reject(new Error(error));
  };
  worker.onerror = (event) => {
    event.preventDefault();
    for (const [, reject] of answers.values())
      reject(new Error(event.message || "the SQLite worker failed"));
    answers.clear();
  };
  return <T>(request: Request, transfer: Transferable[] = []): Promise<T> =>
    new Promise((resolve, reject) => {
      answers.set(++asked, [resolve as (value: unknown) => void, reject]);
      worker.postMessage({ id: asked, request }, transfer);
    });
}

function result(found: Result) {
  const { rows, changes, lastInsertRowId } = found;
  return {
    changes,
    lastInsertRowId,
    async getFirstAsync() {
      return rows[0] ?? null;
    },
    async getAllAsync() {
      return rows;
    },
    async *[Symbol.asyncIterator]() {
      yield* rows;
    },
  };
}

function workerShim(ask: ReturnType<typeof connect>) {
  const run = async (sql: string, params: Params | undefined, shape: Shape) =>
    result(await ask<Result>({ op: "run", sql, params, shape }));
  const database = {
    async prepareAsync(sql: string) {
      const stmt = await ask<number>({ op: "prepare", sql });
      return {
        async executeAsync(params?: Params) {
          return result(await ask<Result>({ op: "execute", stmt, params, shape: "object" }));
        },
        async executeForRawResultAsync(params?: Params) {
          return result(await ask<Result>({ op: "execute", stmt, params, shape: "raw" }));
        },
        getColumnNamesAsync: () => ask<string[]>({ op: "columns", stmt }),
        finalizeAsync: () => ask<void>({ op: "finalize", stmt }),
      };
    },
    execAsync: (sql: string) => ask<void>({ op: "exec", sql }),
    async runAsync(sql: string, params?: Params) {
      const { changes, lastInsertRowId } = await run(sql, params, "object");
      return { changes, lastInsertRowId };
    },
    getAllAsync: async (sql: string, params?: Params) =>
      (await run(sql, params, "object")).getAllAsync(),
    getFirstAsync: async (sql: string, params?: Params) =>
      (await run(sql, params, "object")).getFirstAsync(),
    async closeAsync() {},
  };
  return {
    openDatabaseAsync: async (_name: string) => database,
    tables: (_name: string) => ask<{ name: string; count: number }[]>({ op: "tables" }),
    rows: (_name: string, table: string, limit: number) =>
      ask<{ columns: string[]; values: unknown[][] }>({ op: "rows", table, limit }),
    exportDatabase: (_name: string) => ask<Uint8Array>({ op: "export" }),
  };
}

function askHolder(app: string): Promise<Uint8Array | null> {
  const channel = new BroadcastChannel(`trails-sqlite:${app}`);
  return new Promise<Uint8Array | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), ASK_TIMEOUT);
    channel.onmessage = (event: MessageEvent) => {
      if (event.data?.type !== "bytes") return;
      clearTimeout(timer);
      resolve(event.data.bytes as Uint8Array);
    };
    channel.postMessage({ type: "ask" });
  }).finally(() => channel.close());
}

export async function openSqlite(app: string, starter: Uint8Array | null) {
  const memory = async (bytes: Uint8Array | null, storage: Storage) => {
    const sqljs = await import("./expo-sqlite-sqljs.ts");
    sqljs.seedDatabase("browser.db", bytes);
    return { sqlite: sqljs, storage };
  };
  if (typeof navigator.storage?.getDirectory !== "function") return memory(starter, "memory");
  const worker = new Worker(new URL("./sqlite-worker.ts", import.meta.url), { type: "module" });
  const ask = connect(worker);
  try {
    await ask({ op: "open", app, bytes: starter });
  } catch {
    worker.terminate();
    const held = await askHolder(app);
    return held ? memory(held, "holder") : memory(starter, "starter");
  }
  addEventListener("pagehide", () => worker.terminate());
  return { sqlite: workerShim(ask), storage: "opfs" as Storage };
}
