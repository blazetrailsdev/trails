import type { TabFrame } from "./websocket-driver.ts";

type Listener = ((event: Event) => unknown) | null;

export class TabSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readonly url: string;
  protocol = "";
  readyState = TabSocket.CONNECTING;
  onopen: Listener = null;
  onmessage: Listener = null;
  onclose: Listener = null;
  onerror: Listener = null;
  private port: MessagePort;

  constructor(
    url: string | URL,
    protocols: string | string[] = [],
    connect: (port: MessagePort, url: string, protocols: string[]) => void = TabSocket.connect,
  ) {
    this.url = new URL(url, globalThis.location?.href).href;
    const channel = new MessageChannel();
    this.port = channel.port1;
    this.port.onmessage = (event: MessageEvent<TabFrame>) => this.receive(event.data);
    connect(channel.port2, this.url, [protocols].flat());
    this.port.addEventListener("close", () => {
      setTimeout(() => this.finish(1006, ""));
    });
    globalThis.addEventListener?.("pagehide", this.goAway);
  }

  static connect(port: MessagePort, url: string, protocols: string[]): void {
    const worker = navigator.serviceWorker?.controller;
    if (!worker) throw new Error("the playground's service worker is not running");
    worker.postMessage({ type: "sw:socket", url, page: location.href, protocols }, [port]);
  }

  send(data: string | ArrayBufferLike | ArrayBufferView): void {
    if (this.readyState === TabSocket.CONNECTING) {
      throw new DOMException("Still in CONNECTING state.", "InvalidStateError");
    }
    if (this.readyState !== TabSocket.OPEN) return;
    const payload =
      typeof data === "string"
        ? data
        : ArrayBuffer.isView(data)
          ? new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength))
          : new Uint8Array(data.slice(0));
    this.port.postMessage({ type: "message", data: payload } satisfies TabFrame);
  }

  close(code?: number, reason = ""): void {
    if (code !== undefined && code !== 1000 && !(code >= 3000 && code <= 4999)) {
      throw new DOMException(
        `The code must be either 1000, or between 3000 and 4999. ${code} is neither.`,
        "InvalidAccessError",
      );
    }
    if (this.readyState >= TabSocket.CLOSING) return;
    if (this.readyState === TabSocket.CONNECTING) {
      this.finish(1006, "");
      return;
    }
    this.readyState = TabSocket.CLOSING;
    this.port.postMessage({ type: "close", code: code ?? 1005, reason } satisfies TabFrame);
  }

  private goAway = (): void => {
    if (this.readyState <= TabSocket.OPEN) {
      this.port.postMessage({ type: "close", code: 1001, reason: "" } satisfies TabFrame);
    }
    this.finish(1001, "");
  };

  private receive(frame: TabFrame): void {
    if (frame.type === "open") {
      if (this.readyState !== TabSocket.CONNECTING) return;
      this.protocol = frame.protocol ?? "";
      this.readyState = TabSocket.OPEN;
      this.onopen?.(new Event("open"));
    } else if (frame.type === "message") {
      if (this.readyState !== TabSocket.OPEN) return;
      this.onmessage?.(new MessageEvent("message", { data: frame.data }));
    } else {
      if (this.readyState === TabSocket.OPEN) {
        this.port.postMessage({
          type: "close",
          code: frame.code,
          reason: frame.reason,
        } satisfies TabFrame);
      }
      this.finish(frame.code, frame.reason);
    }
  }

  private finish(code: number, reason: string): void {
    if (this.readyState === TabSocket.CLOSED) return;
    this.readyState = TabSocket.CLOSED;
    globalThis.removeEventListener?.("pagehide", this.goAway);
    this.port.close();
    setTimeout(() => {
      if (code === 1006) this.onerror?.(new Event("error"));
      this.onclose?.(new CloseEvent("close", { code, reason, wasClean: code !== 1006 }));
    });
  }
}
