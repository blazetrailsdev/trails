import { syncBuiltinLoader } from "./builtin-module.js";

/** @noRailsEquivalent PERMANENT */
export interface WorkerAdapter {
  run(
    module: string | URL,
    name: string,
    args?: readonly unknown[],
    options?: { transfer?: readonly Uint8Array[] },
  ): Promise<unknown>;
}

type WorkerReply = { result: unknown } | { error: unknown };

interface NodeWorker {
  on(event: "message", listener: (reply: WorkerReply) => void): unknown;
  on(event: "error" | "messageerror", listener: (error: unknown) => void): unknown;
  on(event: "exit", listener: (code: number) => void): unknown;
  terminate(): Promise<number>;
}

interface NodeWorkerThreads {
  Worker: new (
    source: string,
    options: { eval: true; workerData: unknown; transferList: ArrayBufferLike[] },
  ) => NodeWorker;
}

interface WebWorker {
  onmessage: ((event: { data: WorkerReply }) => void) | null;
  onmessageerror: ((event: unknown) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  postMessage(message: unknown, transfer: ArrayBufferLike[]): void;
  terminate(): void;
}

const registry = new Map<string, WorkerAdapter>();
let currentAdapterName: string | null = null;

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function registerWorkerAdapter(name: string, adapter: WorkerAdapter): void {
  registry.set(name, adapter);
}

const CALL = `const call = async (data, post) => {
  try {
    post({ result: await (await import(data.module))[data.name](...data.args) });
  } catch (error) {
    try {
      post({ error });
    } catch {
      post({ error: new Error(String(error)) });
    }
  }
};`;

const NODE_WORKER = `${CALL}
const { parentPort, workerData } = process.getBuiltinModule("node:worker_threads");
call(workerData, (reply) => parentPort.postMessage(reply));`;

const WEB_WORKER = `${CALL}
self.onmessage = (event) => call(event.data, (reply) => self.postMessage(reply));`;

function transferList(transfer: readonly Uint8Array[] = []): ArrayBufferLike[] {
  return [...new Set(transfer.map((bytes) => bytes.buffer))];
}

function buildNodeAdapter({ Worker }: NodeWorkerThreads): WorkerAdapter {
  return {
    async run(module, name, args = [], { transfer } = {}) {
      const worker = new Worker(NODE_WORKER, {
        eval: true,
        workerData: { module: String(module), name, args },
        transferList: transferList(transfer),
      });
      try {
        const reply = await new Promise<WorkerReply>((resolve, reject) => {
          worker.on("message", resolve);
          worker.on("messageerror", reject);
          worker.on("error", reject);
          worker.on("exit", (code) =>
            reject(new Error(`Worker exited with code ${code} before ${name} returned`)),
          );
        });
        if ("error" in reply) throw reply.error;
        return reply.result;
      } finally {
        await worker.terminate();
      }
    },
  };
}

function buildWebAdapter(Worker: new (url: string, options: object) => WebWorker): WorkerAdapter {
  return {
    async run(module, name, args = [], { transfer } = {}) {
      const url = URL.createObjectURL(new Blob([WEB_WORKER], { type: "text/javascript" }));
      const worker = new Worker(url, { type: "module" });
      try {
        const reply = await new Promise<WorkerReply>((resolve, reject) => {
          worker.onmessage = ({ data }) => resolve(data);
          worker.onmessageerror = () =>
            reject(new Error(`The result of ${name} could not be deserialized`));
          worker.onerror = ({ message }) =>
            reject(new Error(message ?? `Worker failed to run ${name}`));
          worker.postMessage({ module: String(module), name, args }, transferList(transfer));
        });
        if ("error" in reply) throw reply.error;
        return reply.result;
      } finally {
        worker.terminate();
        URL.revokeObjectURL(url);
      }
    },
  };
}

function hostAdapter(): WorkerAdapter | null {
  const host = globalThis as {
    process?: { versions?: { node?: string } };
    Worker?: new (url: string, options: object) => WebWorker;
  };
  const req = host.process?.versions?.node ? syncBuiltinLoader() : null;
  if (req) return buildNodeAdapter(req("node:worker_threads") as NodeWorkerThreads);
  return typeof host.Worker === "function" ? buildWebAdapter(host.Worker) : null;
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export async function getWorkerAsync(): Promise<WorkerAdapter> {
  if (currentAdapterName !== null) {
    const adapter = registry.get(currentAdapterName);
    if (!adapter) throw new Error(`Worker adapter "${currentAdapterName}" is not registered.`);
    return adapter;
  }
  const adapter = hostAdapter();
  if (adapter) return adapter;
  throw new Error(
    "No worker adapter configured. Call registerWorkerAdapter(name, adapter) and set workerAdapterConfig.adapter to that name.",
  );
}

/** @noRailsEquivalent PERMANENT */
export const workerAdapterConfig = {
  /** @noRailsEquivalent PERMANENT */
  get adapter(): string | null {
    return currentAdapterName;
  },
  /** @noRailsEquivalent PERMANENT */
  set adapter(name: string | null) {
    currentAdapterName = name;
  },
};
