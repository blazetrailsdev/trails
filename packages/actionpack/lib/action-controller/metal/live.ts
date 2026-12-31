import { ContentDisposition } from "../../action-dispatch/http/content-disposition.js";
import { Mime, MimeType } from "../../action-dispatch/http/mime-type.js";
import type { Request } from "../../action-dispatch/http/request.js";
import type { CookieResponse } from "../../action-dispatch/middleware/cookies.js";
import {
  Response as DispatchResponse,
  Buffer as ResponseBuffer,
} from "../../action-dispatch/http/response.js";
import { excBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { ClosedQueueError } from "@blazetrails/ruby-compat/closed-queue-error";
import { toEnum } from "@blazetrails/ruby-compat/enumerator";
import { File } from "@blazetrails/ruby-compat/file";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { IOError } from "@blazetrails/ruby-compat/io-error";
import { rbObjClassname, rbObjRespondTo, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Queue, SizedQueue } from "@blazetrails/ruby-compat/queue";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import { stringDelete } from "@blazetrails/ruby-compat/string/delete";
import { isSymbol } from "@blazetrails/ruby-compat/symbol";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { ThreadError } from "@blazetrails/ruby-compat/thread-error";
import { CachedThreadPool } from "@blazetrails/ruby-compat/thread-pool-executor";
import {
  ActiveSupportJSON,
  Concern,
  IsolatedExecutionState,
  Notifications,
  classAttribute,
  extend,
  mattrAccessor,
  runLoadHooks,
} from "@blazetrails/activesupport";
import { ActionView } from "@blazetrails/actionview/namespaces";
import { Base } from "../base.js";

export class ClientDisconnected extends RuntimeError {}

type ErrorCallback = () => unknown;

export class Buffer extends ResponseBuffer<Queue<string | null>> {
  /** @internal */
  static _queueSize: number | null = 10;

  static get queueSize(): number | null {
    return this._queueSize;
  }

  static set queueSize(value: number | null) {
    this._queueSize = value;
  }

  ignoreDisconnect: boolean;

  /** @internal */
  protected _errorCallback: ErrorCallback;
  /** @internal */
  protected _aborted: boolean;

  constructor(response: DispatchResponse | null) {
    const klass = new.target;
    super(response, klass.prototype.buildQueue(klass.queueSize));
    this._errorCallback = () => true;
    this._aborted = false;
    this.ignoreDisconnect = false;
  }

  override write(string: string | Uint8Array): number | Promise<number> {
    if (!this._response!.committed) {
      if (this._response!.headers.get("Cache-Control") === undefined) {
        this._response!.headers.set("Cache-Control", "no-cache");
      }
      this._response!.deleteHeader("Content-Length");
    }

    const rescue = (e: unknown): number => {
      if (!(e instanceof ClosedQueueError)) throw e;
      if (this.isConnected) throw new IOError("closed stream");
      return 0;
    };
    const written = (): number => {
      if (!this.isConnected) {
        this._buf.clear();

        if (!this.ignoreDisconnect) {
          throw new ClientDisconnected("client disconnected");
        }
      }

      return rbStrBytesize(string);
    };

    let pushed: number | Promise<number>;
    try {
      pushed = super.write(string);
    } catch (e) {
      pushed = rescue(e);
    }
    return pushed instanceof Promise ? pushed.catch(rescue).then(written) : written();
  }

  writeln(string: string): number | Promise<number> {
    return this.write(string.endsWith("\n") ? string : `${string}\n`);
  }

  override close(): void {
    super.close();
    this._buf.close();
  }

  override abort(): void {
    this._aborted = true;
    this._buf.close();
    this._buf.clear();
  }

  get isConnected(): boolean {
    return !this._aborted;
  }

  /** @noRailsEquivalent PERMANENT */
  override each(block?: (chunk: unknown) => unknown): unknown {
    if (this._strBody !== null) {
      if (!block) return toEnum(this, "each");

      return block(this._strBody);
    } else {
      const popped: string[] = [];
      try {
        while (true) {
          if (this._buf.isClosed() && this._buf.isEmpty()) break;
          const str = this._buf.pop(true);
          if (str === null) break;
          popped.push(str);
        }
      } catch (e) {
        if (e instanceof ThreadError) {
          const pushes = popped.map((str) => this._buf.push(str));
          new Thread(() => Promise.all(pushes));
        }
        throw e;
      }
      if (!block) return toEnum(popped, "each");

      popped.forEach(block);
    }
  }

  onError(block: ErrorCallback): void {
    this._errorCallback = block;
  }

  callOnError(): unknown {
    return this._errorCallback();
  }

  /** @internal */
  protected override async eachChunk(
    block: (chunk: unknown) => void | Promise<void>,
  ): Promise<void> {
    while (true) {
      const str = await this._buf.pop();
      if (str === null) break;
      await block(str);
    }
  }

  /** @internal */
  protected buildQueue(queueSize: number | null): Queue<string | null> {
    return queueSize ? new SizedQueue(queueSize) : new Queue();
  }
}

export class SSE {
  static readonly PERMITTED_OPTIONS = ["retry", "event", "id"] as const;

  private _stream: { write(s: string): unknown; close(): unknown };
  private _options: { retry?: number | string; event?: string; id?: number | string };

  constructor(
    stream: { write(s: string): unknown; close(): unknown },
    options: { retry?: number | string; event?: string; id?: number | string } = {},
  ) {
    this._stream = stream;
    this._options = options;
  }

  close(): unknown {
    return this._stream.close();
  }

  write(
    object: unknown,
    options: { retry?: number | string; event?: string; id?: number | string } = {},
  ): Promise<void> {
    if (typeof object === "string") {
      return this.performWrite(object, options);
    } else {
      return this.performWrite(ActiveSupportJSON.encode(object), options);
    }
  }

  /** @internal */
  private async performWrite(
    json: string,
    options: { retry?: number | string; event?: string; id?: number | string },
  ): Promise<void> {
    const currentOptions: Record<string, string | number | boolean | null | undefined> = {
      ...this._options,
      ...options,
    };

    let event = "";
    for (const optionName of SSE.PERMITTED_OPTIONS) {
      const optionValue = currentOptions[optionName];
      if (optionValue != null && optionValue !== false) {
        event += `${optionName}: ${rbObjAsString(optionValue)}\n`;
      }
    }

    const message = json.replace(/\n/g, "\ndata: ");
    event += `data: ${message}\n\n`;
    await this._stream.write(event);
  }
}

export class Response extends DispatchResponse {
  /** @internal */
  protected override beforeCommitted(): void {
    super.beforeCommitted();
    const jar = this.request!.cookieJar();
    if (!this.committed) jar.write(this as CookieResponse);
  }

  /** @internal */
  buildBuffer(response: DispatchResponse, body: Iterable<string>): Buffer | Promise<Buffer> {
    const buf = new Buffer(response);
    let written: unknown;
    for (const part of body) {
      written = written instanceof Promise ? written.then(() => buf.write(part)) : buf.write(part);
    }
    return written instanceof Promise ? written.then(() => buf) : buf;
  }
}

export interface LiveControllerHost {
  request: { getHeader?(name: string): string | undefined; format(): { symbol?: string } };
  response: Response;
  newControllerThread(block: () => void | Promise<void>): Promise<void>;
  cleanUpThreadLocals(locals: [string, unknown][], thread: Thread): void;
  logError(exception: Error): void;
}

export async function process(this: LiveControllerHost, name: string): Promise<void> {
  const t1 = Thread.current();
  const locals = t1.keys().map((key): [string, unknown] => [key, t1.get(key)]);

  let error: unknown = undefined;
  let errorSet = false;
  await this.newControllerThread(async () => {
    const t2 = Thread.current();

    locals.forEach(([k, v]) => t2.set(k, v));
    await IsolatedExecutionState.shareWith(
      t1,
      {
        except: (this.constructor as typeof Base & { liveStreamingExcludedKeys: string[] | null })
          .liveStreamingExcludedKeys,
      },
      async () => {
        try {
          await rbCallSuper(this, process, name);
        } catch (e) {
          const resp = this.response;
          if (resp.committed) {
            try {
              if (this.request.format().symbol === ":html") {
                await (resp.stream as Buffer).write(ActionView.Base.streamingCompletionOnException);
              }
              (resp.stream as Buffer).callOnError();
            } catch (exception) {
              this.logError(exception as Error);
            } finally {
              this.logError(e as Error);
              await (resp.stream as Buffer).close();
            }
          } else {
            error = e;
            errorSet = true;
          }
        } finally {
          this.cleanUpThreadLocals(locals, t2);

          this.response.commitBang();
        }
      },
    );
  });

  await this.response.awaitCommit();

  if (errorSet) throw error;
}

export function setResponseBody(this: LiveControllerHost, body: unknown): void | Promise<void> {
  const assigned = rbCallSuper(this, setResponseBody, body);
  if (assigned instanceof Promise) {
    return assigned.then(() => {
      if (this.response) return this.response.close() as void | Promise<void>;
    });
  }
  if (this.response) return this.response.close() as void | Promise<void>;
}

export interface SendStreamOptions {
  filename: string;
  disposition?: string;
  type?: string | null;
}

export async function sendStream(
  this: LiveControllerHost,
  { filename, disposition = "attachment", type = null }: SendStreamOptions,
  block: (stream: Buffer) => unknown,
): Promise<void> {
  try {
    const payload = { filename, disposition, type };
    await Notifications.instrument("send_stream.action_controller", payload, async () => {
      this.response.headers.set(
        "Content-Type",
        (isSymbol(type) ? (Mime.get(type.slice(1))?.toString() ?? "") : type) ??
          MimeType.lookupByExtension(
            stringDelete(File.extname(filename).toLowerCase(), "."),
          )?.toString() ??
          "application/octet-stream",
      );

      this.response.headers.set(
        "Content-Disposition",
        ContentDisposition.format({ disposition, filename }),
      );

      await block(this.response.stream as Buffer);
    });
  } finally {
    await (this.response.stream as Buffer).close();
  }
}

/** @internal */
export async function newControllerThread(
  this: LiveControllerHost,
  block: () => void | Promise<void>,
): Promise<boolean> {
  return liveThreadPoolExecutor().post(() => {
    const t2 = Thread.current();
    t2.abortOnException = true;
    return block();
  });
}

/** @internal */
export function cleanUpThreadLocals(
  this: LiveControllerHost,
  locals: [string, unknown][],
  thread: Thread,
): void {
  locals.forEach(([k, _]) => thread.set(k, null));
}

let _liveThreadPoolExecutor: CachedThreadPool | undefined;

export function liveThreadPoolExecutor(): CachedThreadPool {
  return (_liveThreadPoolExecutor ??= new CachedThreadPool({ name: "action_controller.live" }));
}

export async function makeResponseBang(this: object, request: Request): Promise<DispatchResponse> {
  if ((request.getHeader("SERVER_PROTOCOL") ?? request.getHeader("HTTP_VERSION")) === "HTTP/1.0") {
    return rbCallSuper(this, makeResponseBang, request) as Promise<DispatchResponse>;
  } else {
    const res = await Response.new();
    res.request = request;
    return res;
  }
}

export const ClassMethods = { makeResponseBang };

/** @internal */
export function logError(this: LiveControllerHost, exception: Error): void {
  const logger = Base.logger;
  if (logger == null) return;

  logger.fatal(undefined, () => {
    let message = `\n${rbObjClassname(exception)} (${exception.message}):\n`;
    if (rbObjRespondTo(exception, "annotatedSourceCode")) {
      message += rbObjAsString(
        (exception as Error & { annotatedSourceCode(): unknown }).annotatedSourceCode(),
      );
    }
    message += "  " + excBacktrace(exception)!.join("\n  ");
    return `${message}\n\n`;
  });
}

export const Live = {
  ClassMethods,
  process,
  sendStream,
  newControllerThread,
  cleanUpThreadLocals,
  logError,
  setResponseBody,
};
extend(Live, Concern);
mattrAccessor.call(Live, "liveStreamingExcludedKeys", { default: [] });
Concern.included.call(Live, null, function (this: object) {
  classAttribute.call(this, "liveStreamingExcludedKeys", {
    instanceAccessor: false,
    default: (Live as typeof Live & { liveStreamingExcludedKeys: string[] })
      .liveStreamingExcludedKeys,
  });
});

runLoadHooks("action_controller_live", Live);
