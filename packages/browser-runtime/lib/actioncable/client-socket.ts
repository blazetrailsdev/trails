import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";

type Env = Record<string, unknown>;
type Data = string | Uint8Array;

interface EventTarget {
  onOpen(): unknown;
  onMessage(data: Data): unknown;
  onError(message: string): unknown;
  onClose(reason: string, code: number): unknown;
}

export type TabFrame =
  | { type: "open"; protocol: string | undefined }
  | { type: "message"; data: Data }
  | { type: "close"; code: number; reason: string };

export const TAB_PORT = "trails.tab_port";

/** @noRailsEquivalent CONVERGEABLE tab-action-cable-transport */
export class ClientSocket {
  static determineUrl(env: Env): string {
    const scheme = ClientSocket.isSecureRequest(env) ? "wss:" : "ws:";
    return `${scheme}//${(env["HTTP_HOST"] as string | undefined) ?? ""}${(env["REQUEST_URI"] as string | undefined) ?? ""}`;
  }

  static isSecureRequest(env: Env): boolean {
    if (env["HTTPS"] === "on") return true;
    if (env["HTTP_X_FORWARDED_SSL"] === "on") return true;
    if (env["HTTP_X_FORWARDED_SCHEME"] === "https") return true;
    if (env["HTTP_X_FORWARDED_PROTO"] === "https") return true;
    if (env["rack.url_scheme"] === "https") return true;

    return false;
  }

  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readonly env: Env;
  readonly url: string;
  readonly protocol: string | undefined;
  private _eventTarget: EventTarget;
  private _port: MessagePort;
  private _driverStarted: boolean | null;
  private _closeParams: [string, number];
  private _readyState: number;

  constructor(
    env: Env,
    eventTarget: EventTarget,
    _eventLoop: unknown,
    protocols: readonly string[],
  ) {
    this.env = env;
    this._eventTarget = eventTarget;

    this.url = ClientSocket.determineUrl(this.env);

    this._driverStarted = null;
    this._closeParams = ["", 1006];

    this._readyState = ClientSocket.CONNECTING;

    const offered = String(env["HTTP_SEC_WEBSOCKET_PROTOCOL"] ?? "")
      .split(/\s*,\s*/)
      .filter((p) => p);
    this.protocol = offered.find((p) => protocols.includes(p));

    this._port = env[TAB_PORT] as MessagePort;
    this._port.onmessage = (event: MessageEvent<TabFrame>) => {
      const frame = event.data;
      if (frame.type === "message") this.parse(frame.data);
      else if (frame.type === "close") this.beginClose(frame.reason, frame.code);
    };
    this._port.onmessageerror = () => this.emitError("could not read a message from the tab");
  }

  startDriver(): void {
    if (this._driverStarted) return;

    this._driverStarted = true;
    this._port.postMessage({ type: "open", protocol: this.protocol } satisfies TabFrame);
    this.open();
  }

  rackResponse(): [number, Record<string, string>, unknown[]] {
    this.startDriver();
    return [-1, {}, []];
  }

  write(data: Data): boolean {
    this._port.postMessage({ type: "message", data } satisfies TabFrame);
    return true;
  }

  transmit(message: unknown): boolean {
    if (this._readyState > ClientSocket.OPEN) return false;
    if (typeof message === "number" || typeof message === "bigint") {
      return this.write(message.toString());
    } else if (typeof message === "string") {
      return this.write(message);
    } else if (Array.isArray(message)) {
      return this.write(Uint8Array.from(message as number[]));
    } else {
      return false;
    }
  }

  close(code: number | null = null, reason: string | null = null): boolean {
    code ??= 1000;
    reason ??= "";

    if (!(code === 1000 || (code >= 3000 && code <= 4999))) {
      throw new ArgumentError(
        "Failed to execute 'close' on WebSocket: " +
          "The code must be either 1000, or between 3000 and 4999. " +
          `${code} is neither.`,
      );
    }

    if (this._readyState !== ClientSocket.CLOSED) this._readyState = ClientSocket.CLOSING;
    this._port.postMessage({ type: "close", code, reason } satisfies TabFrame);
    this.beginClose(reason, code);
    return true;
  }

  parse(data: Data): void {
    this.receiveMessage(data);
  }

  clientGone(): void {
    this.finalizeClose();
  }

  isAlive(): boolean {
    return this._readyState === ClientSocket.OPEN;
  }

  /** @internal */
  private open(): void {
    if (this._readyState !== ClientSocket.CONNECTING) return;
    this._readyState = ClientSocket.OPEN;

    this._eventTarget.onOpen();
  }

  /** @internal */
  private receiveMessage(data: Data): void {
    if (this._readyState !== ClientSocket.OPEN) return;

    this._eventTarget.onMessage(data);
  }

  /** @internal */
  private emitError(message: string): void {
    if (this._readyState >= ClientSocket.CLOSING) return;

    this._eventTarget.onError(message);
  }

  /** @internal */
  private beginClose(reason: string, code: number): void {
    if (this._readyState === ClientSocket.CLOSED) return;
    this._readyState = ClientSocket.CLOSING;
    this._closeParams = [reason, code];

    this._port.close();
    this.finalizeClose();
  }

  /** @internal */
  private finalizeClose(): void {
    if (this._readyState === ClientSocket.CLOSED) return;
    this._readyState = ClientSocket.CLOSED;

    this._eventTarget.onClose(...this._closeParams);
  }
}
