import { Duration } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect, rtest } from "@blazetrails/ruby-compat/object";

export interface OnceableState {
  /** @internal */
  _once: boolean;
  /** @internal */
  _fresh: boolean;
  onceKey: unknown;
  onceExpiresIn: unknown;
}

type PropOnceableHost = OnceableState;

export function isOnce(this: PropOnceableHost): boolean {
  return this._once;
}

export function isFresh(this: PropOnceableHost): boolean {
  return this._fresh;
}

export function expiresAt(this: PropOnceableHost): number | null {
  if (!rtest(this.onceExpiresIn)) return null;

  let timestamp: number;
  if (this.onceExpiresIn instanceof Duration) {
    timestamp = Time.current().plus(this.onceExpiresIn).toF();
  } else if (typeof this.onceExpiresIn === "number") {
    timestamp = Time.current().toF() + this.onceExpiresIn;
  } else {
    throw new ArgumentError(`Invalid \`expires_in\` value: ${rbInspect(this.onceExpiresIn)}`);
  }

  return Math.trunc(timestamp * 1000);
}

export const PropOnceable = { isOnce, isFresh, expiresAt };
