import { resolveObjectURL } from "node:buffer";
import { Worker as NodeWorker } from "node:worker_threads";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getWorkerAsync,
  registerWorkerAdapter,
  workerAdapterConfig,
} from "../lib/worker-adapter.js";

const calls = new URL("./fixtures/worker/calls.mjs", import.meta.url);

class FakeWebWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((error: Error) => void) | null = null;
  readonly #blob: Blob;
  #worker: NodeWorker | null = null;

  constructor(url: string) {
    this.#blob = resolveObjectURL(url)! as Blob;
  }

  async postMessage(message: unknown, transfer: ArrayBuffer[]): Promise<void> {
    const clone = structuredClone(message, { transfer });
    const prelude =
      'const { parentPort } = process.getBuiltinModule("node:worker_threads");' +
      "globalThis.self = { postMessage: (data) => parentPort.postMessage(data) };" +
      'parentPort.on("message", (data) => self.onmessage({ data }));';
    this.#worker = new NodeWorker(prelude + (await this.#blob.text()), { eval: true });
    this.#worker.on("message", (data) => this.onmessage?.({ data }));
    this.#worker.on("error", (error) => this.onerror?.(error as Error));
    this.#worker.postMessage(clone);
  }

  async terminate(): Promise<void> {
    await this.#worker?.terminate();
  }
}

describe.each(["node", "web"])("the %s worker adapter", (host) => {
  const getWorker = async () => {
    if (host === "node") return getWorkerAsync();
    const { process } = globalThis;
    vi.stubGlobal("process", undefined);
    vi.stubGlobal("Worker", FakeWebWorker);
    try {
      return await getWorkerAsync();
    } finally {
      vi.stubGlobal("process", process);
    }
  };

  afterEach(() => vi.unstubAllGlobals());

  it("runs a module's function and answers its result", async () => {
    const bytes = Uint8Array.of(1, 2, 3);
    expect(await (await getWorker()).run(calls, "sum", [bytes])).toBe(6);
    expect(bytes.length).toBe(3);
  });

  it("transfers a Uint8Array rather than copying it", async () => {
    const bytes = Uint8Array.of(1, 2, 3);
    const worker = await getWorker();
    expect(await worker.run(calls, "sum", [bytes], { transfer: [bytes] })).toBe(6);
    expect(bytes.length).toBe(0);
  });

  it("rejects with what the function raises", async () => {
    const worker = await getWorker();
    await expect(worker.run(calls, "raise", ["no"])).rejects.toThrow(new RangeError("no"));
    await expect(worker.run(calls, "missing")).rejects.toThrow(TypeError);
  });

  it("leaves the event loop free while the function runs", async () => {
    const worker = await getWorker();
    let ticks = 0;
    const timer = setInterval(() => ticks++, 5);
    expect(await worker.run(calls, "spin", [300])).toBe("done");
    clearInterval(timer);
    expect(ticks).toBeGreaterThan(5);
  });
});

describe("registerWorkerAdapter", () => {
  afterEach(() => {
    workerAdapterConfig.adapter = null;
  });

  it("answers the named adapter", async () => {
    const adapter = { run: async () => "host" };
    registerWorkerAdapter("host", adapter);
    workerAdapterConfig.adapter = "host";
    expect(await getWorkerAsync()).toBe(adapter);
    workerAdapterConfig.adapter = "absent";
    await expect(getWorkerAsync()).rejects.toThrow('Worker adapter "absent" is not registered.');
  });
});
