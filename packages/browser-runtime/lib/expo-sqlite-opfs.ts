import { fetchImage } from "./app-image.ts";
import { FAILED_IMPORT } from "./failed-import.ts";
import type { Legacy, Params, Request, Shape } from "./sqlite-worker.ts";

export type Storage = "opfs" | "holder" | "starter" | "memory";

type Result = { rows: unknown[]; changes: number; lastInsertRowId: number };

const ASK_TIMEOUT = 2000;
const WORKER_ATTEMPTS = 3;
const WORKER_NOT_LOADED = "the SQLite worker did not load";

function connect(worker: Worker) {
  let asked = 0;
  let loaded = false;
  const answers = new Map<number, [(value: unknown) => void, (e: Error) => void]>();
  worker.onmessage = (
    event: MessageEvent<{ id: number; value?: unknown; error?: string; code?: number }>,
  ) => {
    loaded = true;
    const { id, value, error, code } = event.data;
    const [resolve, reject] = answers.get(id)!;
    answers.delete(id);
    if (error === undefined) resolve(value);
    else if (code === undefined) reject(new Error(error));
    else {
      const message = `Error code ${code}: ${error.replace(/^SQLITE_\w+: (?:sqlite3 result code \d+: )?/, "")}`;
      reject(Object.assign(new Error(message), { code: "ERR_INTERNAL_SQLITE_ERROR" }));
    }
  };
  const refuse = (message: string) => {
    for (const [, reject] of answers.values()) reject(new Error(message));
    answers.clear();
  };
  worker.onerror = (event) => {
    event.preventDefault();
    if (!event.message) refuse(WORKER_NOT_LOADED);
    else refuse(loaded ? event.message : `${WORKER_NOT_LOADED}: ${event.message}`);
  };
  const ask = <T>(request: Request, transfer: Transferable[] = []): Promise<T> =>
    new Promise((resolve, reject) => {
      answers.set(++asked, [resolve as (value: unknown) => void, reject]);
      worker.postMessage({ id: asked, request }, transfer);
    });
  const stop = () => {
    worker.terminate();
    refuse(WORKER_NOT_LOADED);
  };
  return { worker, ask, stop };
}

function startWorker() {
  const worker = new Worker(new URL("./sqlite-worker-entry.ts", import.meta.url), {
    type: "module",
  });
  return connect(worker);
}

function isDropped(e: unknown): boolean {
  return (
    e instanceof Error && (e.message.startsWith(WORKER_NOT_LOADED) || FAILED_IMPORT.test(e.message))
  );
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

function workerShim(ask: ReturnType<typeof connect>["ask"]) {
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
    apps: (request: Request) => ask<unknown>(request),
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

async function hasOpfs(): Promise<boolean> {
  if (typeof navigator.storage?.getDirectory !== "function") return false;
  return navigator.storage.getDirectory().then(
    () => true,
    (e: unknown) => {
      console.warn(
        `This tab could not open the browser's private file system: ${e instanceof Error ? e.message : String(e)}`,
      );
      return false;
    },
  );
}

export async function openSqlite(
  app: string,
  starter: string | null,
  owner: boolean,
  kept: Uint8Array | null,
  starters: Record<string, string>,
  legacy?: Legacy,
) {
  const memory = async (bytes: Uint8Array | null, storage: Storage) => {
    const memoryDb = await import("./expo-sqlite-memory.ts");
    memoryDb.seedDatabase("browser.db", bytes);
    return { sqlite: memoryDb, storage };
  };
  const fallback = async () => {
    const held = await askHolder(app);
    return held ? memory(held, "holder") : memory(await fetchImage(starter), "starter");
  };
  if (!(await hasOpfs())) {
    return memory(kept ?? legacy?.db ?? (await fetchImage(starter)), "memory");
  }
  if (!owner) return fallback();
  for (let attempt = 1; ; attempt++) {
    const { worker, ask } = startWorker();
    try {
      await ask({ op: "open", app, starter, starters, legacy });
    } catch (e) {
      worker.terminate();
      if (e instanceof Error && /^(there is no app named|could not fetch) /.test(e.message))
        throw e;
      if (isDropped(e)) {
        if (attempt === WORKER_ATTEMPTS) throw e;
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }
      console.warn("This tab could not open its saved database, and runs on a copy of it:", e);
      return fallback();
    }
    addEventListener("pagehide", () => worker.terminate());
    return { sqlite: workerShim(ask), storage: "opfs" as Storage };
  }
}

export function appsClient(starters: Record<string, string>) {
  let running: ReturnType<typeof startWorker> | null = null;
  addEventListener("pagehide", () => running?.worker.terminate());
  return async (request: Request) => {
    for (let attempt = 1; ; attempt++) {
      const used = (running ??= startWorker());
      try {
        return await used.ask<unknown>(request.op === "apps" ? { ...request, starters } : request);
      } catch (e) {
        if (!isDropped(e)) throw e;
        used.stop();
        if (running === used) running = null;
        if (attempt === WORKER_ATTEMPTS) throw e;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  };
}
