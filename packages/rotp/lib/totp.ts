import { Time } from "@blazetrails/date";
import { fixDiv, toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjClass } from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import { OTP, type OTPOptions } from "./otp.js";
import "./otp/uri.js";

export const DEFAULT_INTERVAL = 30;

export interface TOTPOptions extends OTPOptions {
  interval?: number | null;
}

/** @noRailsEquivalent PERMANENT */
export type TimeLike = number | Time | { toI(): number | bigint };

export class TOTP extends OTP {
  readonly interval: number;
  declare readonly issuer: string | null;

  constructor(s: string, options: TOTPOptions = {}) {
    super(s, options);
    this.interval = options.interval ?? DEFAULT_INTERVAL;
    this.issuer = options.issuer ?? null;
  }

  at(time: TimeLike): string {
    return this.generateOtp(this.timecode(time));
  }

  now(): string {
    return this.generateOtp(this.timecode(Time.now()));
  }

  /** @ts-expect-error TS2416: docs/porting/override-arity.md, "Override signature on the instance side". */
  verify(
    otp: string,
    {
      driftAhead = 0,
      driftBehind = 0,
      after = null,
      at = Time.now(),
    }: {
      driftAhead?: number;
      driftBehind?: number;
      after?: TimeLike | null;
      at?: TimeLike;
    } = {},
  ): number | null {
    let timecodes = this.getTimecodes(at, driftBehind, driftAhead);

    if (after != null) timecodes = timecodes.filter((t) => t > this.timecode(after));

    let result: number | null = null;
    for (const t of timecodes) {
      if (super.verify(otp, this.generateOtp(t))) result = t * this.interval;
    }
    return result;
  }

  provisioningUri(name: string | null = null): string {
    return new OTP.URI(this, { accountName: name ?? this.name }).toString();
  }

  /** @internal */
  private getTimecodes(at: TimeLike, driftBehind: number, driftAhead: number): number[] {
    const now = this.timeint(at);
    const timecodeStart = this.timecode(now - driftBehind);
    const timecodeEnd = this.timecode(now + driftAhead);
    return new Range(timecodeStart, timecodeEnd).step(1).toA();
  }

  /** @internal */
  private timeint(time: TimeLike): number {
    if (rbObjClass(time) !== Time) return toI(time) as number;

    return (time as Time).utc().toI();
  }

  /** @internal */
  private timecode(time: TimeLike): number {
    return fixDiv(this.timeint(time), this.interval);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TOTP, null, "ROTP::TOTP"]]);
