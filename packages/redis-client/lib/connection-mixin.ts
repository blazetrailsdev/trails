import { sum } from "@blazetrails/ruby-compat/enumerable";
import { Process } from "@blazetrails/ruby-compat/process";
import { rbDbl2num } from "@blazetrails/ruby-compat/numeric";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import type { Command } from "./command-builder.js";
import {
  type ClientConfig,
  ConnectionError,
  DeadlineExceededError,
  Error,
  type HasCommandAndCode,
  ProtocolError,
  type RawConnection,
  RedisClient,
  type Timeout,
} from "./redis-client.js";

/** @noRailsEquivalent PERMANENT */
export interface ConnectionMixinHost extends RawConnection {
  readonly config: ClientConfig;
  /** @internal */
  _pendingReads: number;
  /** @internal */
  _retryAttempt: number | null;
  /** @internal */
  _config: ClientConfig;
  /** @internal */
  _serverKey: readonly unknown[] | null;
  connect(deadline?: number | null): Promise<unknown>;
  isConnected(): boolean;
  writeMulti(commands: Command[], deadline?: number | null): Promise<unknown>;
  abandonPendingReads(): void;
  checkBlockingDeadlineBang(timeout: Timeout, deadline: number): number;
  checkDeadlineBang(deadline: number): number;
  connectionTimeout(timeout: Timeout): Timeout;
}

const _host = (self: object): ConnectionMixinHost => self as ConnectionMixinHost;

export const ConnectionMixin = {
  get retryAttempt(): number | null {
    return _host(this)._retryAttempt;
  },

  set retryAttempt(retryAttempt: number | null) {
    _host(this)._retryAttempt = retryAttempt;
  },

  get config(): ClientConfig {
    return _host(this)._config;
  },

  async reconnect(this: ConnectionMixinHost, deadline: number | null = null): Promise<unknown> {
    this.close();
    return await this.connect(deadline);
  },

  close(this: ConnectionMixinHost): null {
    this._pendingReads = 0;
    return null;
  },

  async revalidate(this: ConnectionMixinHost): Promise<boolean> {
    if (this._pendingReads > 0 || !_isSameKey(this._serverKey, await this._config.serverKey)) {
      this.close();
      return false;
    } else {
      return this.isConnected();
    }
  },

  async call(
    this: ConnectionMixinHost,
    command: Command,
    timeout: Timeout,
    deadline: number | null = null,
  ): Promise<unknown> {
    try {
      if (deadline !== null) this.checkBlockingDeadlineBang(timeout, deadline);
      this._pendingReads += 1;
      await this.write(command, deadline);
      const result = await this.read(this.connectionTimeout(timeout), deadline);
      this._pendingReads -= 1;
      if (result instanceof Error) {
        (result as Error & HasCommandAndCode)._setCommand(command);
        result._setConfig(this.config);
        result._setRetryAttempt(this._retryAttempt);
        throw result;
      } else {
        return result;
      }
    } catch (error) {
      if (error instanceof DeadlineExceededError) this.abandonPendingReads();
      throw error;
    }
  },

  async callPipelined(
    this: ConnectionMixinHost,
    commands: Command[],
    timeouts: Timeout[] | null,
    deadline: number | null = null,
    { exception = true }: { exception?: boolean } = {},
  ): Promise<unknown[]> {
    try {
      if (deadline !== null) {
        const blockingTimeouts = timeouts?.filter((timeout) => timeout != null);
        if (blockingTimeouts == null || blockingTimeouts.length === 0) {
          this.checkDeadlineBang(deadline);
        } else if (blockingTimeouts.some((timeout) => timeout === false || timeout === 0)) {
          this.checkBlockingDeadlineBang(0, deadline);
        } else {
          this.checkBlockingDeadlineBang(sum(blockingTimeouts as number[]) as number, deadline);
        }
      }
      let firstError: Error | null = null;
      let lastError: Error | null = null;

      const size = commands.length;
      const results = new Array<unknown>(size);
      this._pendingReads += size;
      await this.writeMulti(commands, deadline);

      for (let index = 0; index < size; index++) {
        const timeout = timeouts && (timeouts[index] ?? null);
        const result = await this.read(this.connectionTimeout(timeout), deadline);
        this._pendingReads -= 1;

        if (Array.isArray(result)) {
          for (const res of result) {
            if (res instanceof Error) res._setConfig(this.config);
          }
        } else if (result instanceof Error) {
          (result as Error & HasCommandAndCode)._setCommand(commands[index]);
          result._setConfig(this.config);
          result._setRetryAttempt(this._retryAttempt);

          lastError?._setNextError(result);
          firstError ??= result;
          lastError = result;
        }

        results[index] = result;
      }

      if (firstError && exception) {
        throw firstError;
      } else {
        return results;
      }
    } catch (error) {
      if (error instanceof DeadlineExceededError) this.abandonPendingReads();
      throw error;
    }
  },

  abandonPendingReads(this: ConnectionMixinHost): void {
    if (this._pendingReads > 0) this.close();
  },

  checkBlockingDeadlineBang(this: ConnectionMixinHost, timeout: Timeout, deadline: number): number {
    const remaining = this.checkDeadlineBang(deadline);
    if (timeout === null) return remaining;

    if (timeout === false || timeout === 0 || timeout > remaining) {
      const error = DeadlineExceededError.withConfig(
        `Deadline exceeded: blocking timeout of ${rbInspect(timeout)} doesn't fit in the ${rbInspect(rbDbl2num(Number(remaining.toFixed(3))))}s left`,
        this.config,
      );
      error._setRetryAttempt(this._retryAttempt);
      throw error;
    }
    return remaining;
  },

  checkDeadlineBang(this: ConnectionMixinHost, deadline: number): number {
    const remaining = deadline - Process.clockGettime(Process.CLOCK_MONOTONIC);
    if (remaining <= 0) {
      const error = DeadlineExceededError.withConfig("Deadline exceeded", this.config);
      error._setRetryAttempt(this._retryAttempt);
      throw error;
    }
    return remaining;
  },

  deadlineTimeout(this: ConnectionMixinHost, timeout: Timeout, deadline: number | null): Timeout {
    if (deadline === null) return timeout;

    const remaining = this.checkDeadlineBang(deadline);
    return timeout !== null && timeout !== false && timeout < remaining ? timeout : remaining;
  },

  connectionTimeout(this: ConnectionMixinHost, timeout: Timeout): Timeout {
    if (!(timeout !== null && timeout !== false && timeout > 0)) return timeout;

    return timeout + (this.config.readTimeout as number);
  },

  protocolError(this: ConnectionMixinHost, message: string): ProtocolError {
    const error = ProtocolError.withConfig(message, this.config);
    error._setRetryAttempt(this._retryAttempt);
    return error;
  },

  connectionError(this: ConnectionMixinHost, message: string): ConnectionError {
    const error = ConnectionError.withConfig(message, this.config);
    error._setRetryAttempt(this._retryAttempt);
    return error;
  },
};

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _isSameKey(a: readonly unknown[] | null, b: readonly unknown[]): boolean {
  return a === b || (a !== null && a.every((part, i) => part === b[i]));
}

RedisClient.ConnectionMixin = ConnectionMixin;
