import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { BasicMiddleware } from "./middlewares.js";
import {
  CannotConnectError,
  type ClientConfig,
  ConnectionError,
  type MiddlewareBlock,
  RedisClient,
} from "./redis-client.js";

export const Middleware = {
  async connect<T>(
    this: BasicMiddleware,
    config: ClientConfig,
    block: MiddlewareBlock<T>,
  ): Promise<T> {
    return await config.circuitBreaker!.protect(
      () => rbCallSuper(this, Middleware.connect, config, block) as Promise<T>,
    );
  },

  async call<T>(
    this: BasicMiddleware,
    command: unknown,
    config: ClientConfig,
    block: MiddlewareBlock<T>,
  ): Promise<T> {
    return await config.circuitBreaker!.protect(
      () => rbCallSuper(this, Middleware.call, command, config, block) as Promise<T>,
    );
  },

  async callPipelined<T>(
    this: BasicMiddleware,
    commands: unknown,
    config: ClientConfig,
    block: MiddlewareBlock<T>,
  ): Promise<T> {
    return await config.circuitBreaker!.protect(
      () => rbCallSuper(this, Middleware.callPipelined, commands, config, block) as Promise<T>,
    );
  },
};

export class OpenCircuitError extends CannotConnectError {}

/** @noRailsEquivalent PERMANENT */
export interface CircuitBreakerOptions {
  errorThreshold: unknown;
  errorTimeout: unknown;
  errorThresholdTimeout?: unknown;
  successThreshold?: unknown;
}

export class CircuitBreaker {
  static readonly Middleware = Middleware;
  static readonly OpenCircuitError = OpenCircuitError;

  readonly errorTimeout: number;
  readonly errorThreshold: number;
  readonly errorThresholdTimeout: number;
  readonly successThreshold: number;
  /** @internal */
  private _errors: number[];
  /** @internal */
  private _successes: number;
  /** @internal */
  private _state: "closed" | "open" | "half_open";
  /** @internal */
  private _lock: Mutex;

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   * @inventedArm rbGetKwargs — PERMANENT
   */
  constructor({
    errorThreshold,
    errorTimeout,
    errorThresholdTimeout = errorTimeout,
    successThreshold = 0,
    ...rest
  }: CircuitBreakerOptions) {
    const missing = Object.entries({ errorThreshold, errorTimeout })
      .filter(([, value]) => value === undefined)
      .map(([key]) => `:${key}`);
    if (missing.length > 0) {
      throw new ArgumentError(
        `missing keyword${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}`,
      );
    }
    rbGetKwargs(rest, []);
    this.errorThreshold = kernelInteger(errorThreshold) as number;
    this.errorThresholdTimeout = kernelFloat(errorThresholdTimeout);
    this.errorTimeout = kernelFloat(errorTimeout);
    this.successThreshold = kernelInteger(successThreshold) as number;
    this._errors = [];
    this._successes = 0;
    this._state = "closed";
    this._lock = new Mutex();
  }

  async protect<T>(block: () => T | Promise<T>): Promise<T> {
    if (this._state === "open") {
      await this.refreshState();
    }

    switch (this._state) {
      case "open":
        throw new OpenCircuitError("Too many connection errors happened recently");
      case "closed":
        try {
          return await block();
        } catch (error) {
          if (error instanceof ConnectionError) await this.recordError();
          throw error;
        }
      case "half_open":
        try {
          const result = await block();
          await this.recordSuccess();
          return result;
        } catch (error) {
          if (error instanceof ConnectionError) await this.recordError();
          throw error;
        }
      default:
        throw new RuntimeError(
          `[BUG] RedisClient::CircuitBreaker unexpected @state (${rbInspect(this._state)}})`,
        );
    }
  }

  /** @internal */
  private async refreshState(): Promise<void> {
    const now = RedisClient.now();
    await this._lock.synchronize(() => {
      if (this._state !== "open") return;

      if (this._errors.at(-1)! < now - this.errorTimeout) {
        if (this.successThreshold > 0) {
          this._state = "half_open";
          this._successes = 0;
        } else {
          this._errors = [];
          this._state = "closed";
        }
      }
    });
  }

  /** @internal */
  private async recordError(): Promise<void> {
    const now = RedisClient.now();
    const expiry = now - this.errorThresholdTimeout;
    await this._lock.synchronize(() => {
      if (this._state === "closed") {
        this._errors = this._errors.filter((t) => !(t < expiry));
      }
      this._errors.push(now);
      this._successes = 0;
      if (
        this._state === "half_open" ||
        (this._state === "closed" && this._errors.length >= this.errorThreshold)
      ) {
        this._state = "open";
      }
    });
  }

  /** @internal */
  private async recordSuccess(): Promise<void> {
    if (this._state !== "half_open") return;

    await this._lock.synchronize(() => {
      if (this._state !== "half_open") return;

      this._successes += 1;
      if (this._successes >= this.successThreshold) {
        this._errors = [];
        this._state = "closed";
      }
    });
  }
}

RedisClient.CircuitBreaker = CircuitBreaker;
