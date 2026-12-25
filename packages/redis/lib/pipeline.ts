import type { Block as ReplyBlock, Multi, Pipeline, RedisClient } from "@blazetrails/redis-client";
import { include, rbMakeException, rbObjDup } from "@blazetrails/ruby-compat/include";
import { LocalJumpError } from "@blazetrails/ruby-compat/local-jump-error";
import { methodMissingPrototype } from "@blazetrails/ruby-compat/method-missing-proxy";
import { rbCBasicObject, rbInspect } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Commands, type AllCommands } from "./commands.js";
import { BaseError } from "./errors.js";
import { _setMultiConnection } from "./multi-connection-slot.js";

type Block = ReplyBlock | null | undefined;

/** @noRailsEquivalent PERMANENT */
export type Futurized<M> = {
  [K in keyof M]: M[K] extends (...args: infer A) => Promise<infer T>
    ? (...args: A) => Future<T>
    : M[K];
};

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface PipelinedConnection extends Omit<Futurized<AllCommands>, "multi"> {}

export class PipelinedConnection {
  db: number | null = null;
  /** @internal */
  protected _pipeline: Multi;
  /** @internal */
  protected _client: RedisClient | Multi;
  /** @internal */
  protected _futures: Future[];
  /** @internal */
  protected _exception: boolean;

  constructor(
    pipeline: Multi,
    futures: Future[] = [],
    {
      client = pipeline,
      exception = true,
    }: { client?: RedisClient | Multi; exception?: boolean } = {},
  ) {
    this._pipeline = pipeline;
    this._client = client;
    this._futures = futures;
    this._exception = exception;
  }

  pipelined<T>(block?: (pipeline: this) => T): T {
    if (typeof block !== "function") throw new LocalJumpError("no block given (yield)");
    return block(this);
  }

  async multi(block?: (transaction: MultiConnection) => unknown): Promise<MultiFuture> {
    const transaction = new MultiConnection(this._pipeline, this._futures, {
      client: this._client,
      exception: this._exception,
    });
    this.sendCommand(["multi"]);
    const size = this._futures.length;
    if (typeof block !== "function") throw new LocalJumpError("no block given (yield)");
    await block(transaction);
    const multiFuture = new MultiFuture(this._futures.slice(size));
    this._pipeline.callV(["exec"], (result) => multiFuture._set(result));
    this._futures.push(multiFuture);
    return multiFuture;
  }

  /** @internal */
  synchronize<T>(block: (client: this) => T): T {
    return block(this);
  }

  /** @internal */
  sendCommand(command: unknown[], block?: Block): Future {
    const future = new Future(command, block, this._exception);
    this._pipeline.callV(command, (result) => future._set(result));
    this._futures.push(future);
    return future;
  }

  /** @internal */
  sendBlockingCommand(command: unknown[], timeout: number | null, block?: Block): Future {
    const future = new Future(command, block, this._exception);
    (this._pipeline as Pipeline).blockingCallV(timeout, command, (result) => future._set(result));
    this._futures.push(future);
    return future;
  }
}

include(PipelinedConnection, Commands);
methodMissingPrototype(PipelinedConnection, { delegate: () => null });

export class MultiConnection extends PipelinedConnection {
  override multi(_block?: unknown): Promise<MultiFuture> {
    throw new BaseError("Can't nest multi transaction");
  }

  /** @internal */
  override sendBlockingCommand(command: unknown[], _timeout: number | null, block?: Block): Future {
    return this.sendCommand(command, block);
  }
}

_setMultiConnection(MultiConnection);

export class FutureNotReady extends RuntimeError {
  constructor() {
    super("Value will be available once the pipeline executes.");
  }

  exception(): this {
    return Object.isFrozen(this) ? rbObjDup(this) : this;
  }
}

export class Future<T = unknown> extends rbCBasicObject {
  static readonly FutureNotReady: FutureNotReady = Object.freeze(new FutureNotReady());

  /** @internal */
  protected _command: unknown[];
  /** @internal */
  protected _object: unknown;
  /** @internal */
  protected _coerce: Block;
  /** @internal */
  protected _exception: boolean;

  constructor(command: unknown[], coerce: Block, exception: boolean) {
    super();
    this._command = command;
    this._object = Future.FutureNotReady;
    this._coerce = coerce;
    this._exception = exception;
  }

  inspect(): string {
    return `<Redis::Future ${rbInspect(this._command)}>`;
  }

  _set(object: unknown): T {
    this._object = this._coerce && !(object instanceof Error) ? this._coerce(object) : object;
    return this.value;
  }

  _setUnlessError(object: unknown): T | undefined {
    if (!(this._object instanceof Error)) return this._set(object);
    return undefined;
  }

  get value(): T {
    if (this._exception && this._object instanceof Error) throw rbMakeException(this._object);
    return this._object as T;
  }
}

export class MultiFuture extends Future<unknown[] | null> {
  /** @internal */
  private _futures: Future[];

  constructor(futures: Future[]) {
    super(["exec"], null, false);
    this._futures = futures;
  }

  override _set(replies: unknown): unknown[] | null {
    if (replies != null && !(replies instanceof Error)) {
      this._object = this._futures.map((future, index) => {
        future._set((replies as unknown[])[index]);
        return future.value;
      });
    } else if (replies instanceof Error) {
      for (const future of this._futures) future._setUnlessError(replies);
      this._object = replies;
    } else {
      this._object = replies;
    }
    return this._object as unknown[] | null;
  }
}
