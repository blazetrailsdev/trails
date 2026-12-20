import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { isFinite } from "@blazetrails/ruby-compat/numeric";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Dalli, DeadlineExceededError } from "./dalli.js";

export class Deadline {
  readonly expiresAt: number;

  constructor(seconds: unknown) {
    if (!(typeof seconds === "number" && isFinite(seconds))) {
      throw new ArgumentError(
        `deadline must be a finite number of seconds, got ${rbInspect(seconds)}`,
      );
    }

    this.expiresAt = this.now() + seconds;
  }

  remaining(): number {
    return this.expiresAt - this.now();
  }

  clamp(
    maximum: number,
    {
      minimum = 0.0,
      error = DeadlineExceededError,
    }: { minimum?: number; error?: new (message: string) => Error } = {},
  ): number {
    const left = this.expiresAt - this.now();
    if (left <= minimum) throw new error("Deadline exceeded");

    return Math.min(maximum, left);
  }

  /** @internal */
  now(): number {
    return performance.now() / 1000;
  }
}

Dalli.Deadline = Deadline;
