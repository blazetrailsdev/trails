import "../../constants.telemetry-backoff-policy.generated.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { kernelRand } from "@blazetrails/ruby-compat/kernel-rand";
import { toF, toI } from "@blazetrails/ruby-compat/numeric";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";

export class BackoffPolicy {
  static readonly MIN_TIMEOUT_MS = 30_000;

  static readonly MAX_TIMEOUT_MS = 120_000;

  static readonly MULTIPLIER = 1.5;

  static readonly RANDOMIZATION_FACTOR = 0.5;

  readonly minTimeoutMs: number;
  readonly maxTimeoutMs: number;
  readonly multiplier: number;
  readonly randomizationFactor: number;

  /** @internal */
  private _attempts: number;

  get attempts(): number {
    return this._attempts;
  }

  constructor(
    options: {
      minTimeoutMs?: number;
      maxTimeoutMs?: number;
      multiplier?: number;
      randomizationFactor?: number;
    } = {},
  ) {
    this.minTimeoutMs = Object.hasOwn(options, "minTimeoutMs")
      ? options.minTimeoutMs!
      : (toI(ENV["FLIPPER_BACKOFF_MIN_TIMEOUT_MS"] ?? BackoffPolicy.MIN_TIMEOUT_MS) as number);
    this.maxTimeoutMs = Object.hasOwn(options, "maxTimeoutMs")
      ? options.maxTimeoutMs!
      : (toI(ENV["FLIPPER_BACKOFF_MAX_TIMEOUT_MS"] ?? BackoffPolicy.MAX_TIMEOUT_MS) as number);
    this.multiplier = Object.hasOwn(options, "multiplier")
      ? options.multiplier!
      : toF(ENV["FLIPPER_BACKOFF_MULTIPLIER"] ?? BackoffPolicy.MULTIPLIER);
    this.randomizationFactor = Object.hasOwn(options, "randomizationFactor")
      ? options.randomizationFactor!
      : toF(ENV["FLIPPER_BACKOFF_RANDOMIZATION_FACTOR"] ?? BackoffPolicy.RANDOMIZATION_FACTOR);

    if (!(this.minTimeoutMs >= 0)) {
      throw new ArgumentError(
        `:min_timeout_ms must be >= 0 but was ${rbInspect(this.minTimeoutMs)}`,
      );
    }

    if (!(this.maxTimeoutMs >= 0)) {
      throw new ArgumentError(
        `:max_timeout_ms must be >= 0 but was ${rbInspect(this.maxTimeoutMs)}`,
      );
    }

    if (!(this.minTimeoutMs <= this.maxTimeoutMs)) {
      throw new ArgumentError(
        `:min_timeout_ms (${rbInspect(this.minTimeoutMs)}) must be <= :max_timeout_ms (${rbInspect(this.maxTimeoutMs)})`,
      );
    }

    this._attempts = 0;
  }

  nextInterval(): number {
    let interval = this.minTimeoutMs * this.multiplier ** this._attempts;
    interval = this.addJitter(interval, this.randomizationFactor);

    this._attempts += 1;

    const result = Math.min(interval, this.maxTimeoutMs);
    return result === this.maxTimeoutMs ? this.addJitter(result, 0.05) : result;
  }

  reset(): void {
    this._attempts = 0;
  }

  /** @internal */
  private addJitter(base: number, randomizationFactor: number): number {
    const randomNumber = kernelRand() as number;
    const maxDeviation = base * randomizationFactor;
    const deviation = randomNumber * maxDeviation;

    if (randomNumber < 0.5) {
      return base - deviation;
    } else {
      return base + deviation;
    }
  }
}
