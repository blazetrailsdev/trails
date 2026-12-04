type Data = string | Uint8Array;
type Listener = (event: { data?: Data; reason?: string; code?: number; message?: string }) => void;
type Request = { method: string; url: string; headers: Record<string, string> };

export type TabFrame =
  | { type: "open"; protocol: string | undefined }
  | { type: "message"; data: Data }
  | { type: "close"; code: number; reason: string };

export const TAB_PORT_HEADER = "x-trails-tab-port";

const seated = new Map<string, MessagePort>();
const unstarted = new Map<string, TabDriver>();
let nextPort = 0;

export function seatPort(port: MessagePort): string {
  const id = String(++nextPort);
  seated.set(id, port);
  return id;
}

export function refuseUpgrade(id: string): void {
  const port = seated.get(id);
  seated.delete(id);
  const driver = unstarted.get(id);
  unstarted.delete(id);
  if (driver) driver.refuse();
  else if (port) {
    port.postMessage({ type: "close", code: 1006, reason: "" } satisfies TabFrame);
    port.close();
  }
}

const CONNECTING = 0;
const OPEN = 1;
const CLOSING = 2;
const CLOSED = 3;

class TabDriver {
  readonly io = { on: () => this };
  readonly protocol: string | undefined;
  private listeners = new Map<string, Listener[]>();
  private port: MessagePort;
  private state = CONNECTING;
  private queue: Data[] = [];
  private id: string;

  constructor(request: Request, { protocols = [] }: { protocols?: readonly string[] } = {}) {
    this.id = request.headers[TAB_PORT_HEADER];
    this.port = seated.get(this.id)!;
    seated.delete(this.id);
    unstarted.set(this.id, this);
    const offered = (request.headers["sec-websocket-protocol"] ?? "")
      .split(/\s*,\s*/)
      .filter((p) => p);
    this.protocol = offered.find((p) => protocols.includes(p));
    this.port.onmessage = (event: MessageEvent<TabFrame>) => this.receive(event.data);
    this.port.onmessageerror = () =>
      this.emit("error", { message: "could not read a message from the tab" });
    this.port.addEventListener("close", () => {
      if (this.state === CONNECTING) this.abandon();
      else setTimeout(() => this.finish("", 1006));
    });
  }

  on(event: string, listener: Listener): this {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }

  start(): boolean {
    if (this.state !== CONNECTING) return false;
    unstarted.delete(this.id);
    this.state = OPEN;
    this.port.postMessage({ type: "open", protocol: this.protocol } satisfies TabFrame);
    for (const data of this.queue.splice(0)) this.send(data);
    this.emit("open", {});
    return true;
  }

  text(message: string): boolean {
    return this.send(message);
  }

  binary(message: number[] | Uint8Array): boolean {
    return this.send(Uint8Array.from(message));
  }

  close(reason = "", code = 1000): boolean {
    if (this.state === CONNECTING) {
      this.finish(reason, code);
      return true;
    }
    if (this.state !== OPEN) return false;
    this.state = CLOSING;
    this.port.postMessage({ type: "close", code, reason } satisfies TabFrame);
    return true;
  }

  parse(): void {}

  refuse(): void {
    if (this.state !== CONNECTING) return;
    this.port.postMessage({ type: "close", code: 1006, reason: "" } satisfies TabFrame);
    this.abandon();
  }

  private abandon(): void {
    this.state = CLOSED;
    unstarted.delete(this.id);
    this.port.close();
  }

  private send(data: Data): boolean {
    if (this.state > OPEN) return false;
    if (this.state === CONNECTING) {
      this.queue.push(data);
      return true;
    }
    this.port.postMessage({ type: "message", data } satisfies TabFrame);
    return true;
  }

  private receive(frame: TabFrame): void {
    if (frame.type === "message") {
      if (this.state === OPEN) this.emit("message", { data: frame.data });
    } else if (frame.type === "close") {
      if (this.state === CONNECTING) return this.abandon();
      if (this.state === OPEN) {
        this.port.postMessage({
          type: "close",
          code: frame.code,
          reason: frame.reason,
        } satisfies TabFrame);
      }
      this.finish(frame.reason, frame.code);
    }
  }

  private finish(reason: string, code: number): void {
    if (this.state === CLOSED) return;
    this.state = CLOSED;
    unstarted.delete(this.id);
    this.port.close();
    this.emit("close", { reason, code });
  }

  private emit(event: string, payload: Parameters<Listener>[0]): void {
    for (const listener of this.listeners.get(event) ?? []) listener(payload);
  }
}

export default {
  http: (request: Request, options?: { protocols?: readonly string[] }) =>
    new TabDriver(request, options),
  isWebSocket: (request: Request) =>
    request.method === "GET" &&
    /\bupgrade\b/i.test(request.headers["connection"] ?? "") &&
    /^websocket$/i.test(request.headers["upgrade"] ?? "") &&
    seated.has(request.headers[TAB_PORT_HEADER] ?? ""),
};
