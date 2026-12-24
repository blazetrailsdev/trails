import { Range } from "@blazetrails/ruby-compat/range";
import { OTP } from "./otp.js";
import "./otp/uri.js";

export class HOTP extends OTP {
  at(count: number): string {
    return this.generateOtp(count);
  }

  /** @ts-expect-error TS2416: docs/porting/override-arity.md, "Override signature on the instance side". */
  verify(otp: string, counter: number, { retries = 0 }: { retries?: number } = {}): number | null {
    const counters = new Range(counter, counter + retries).toA();
    return counters.find((c) => super.verify(otp, this.at(c))) ?? null;
  }

  provisioningUri(name: string | null = null, initialCount = 0): string {
    return new OTP.URI(this, {
      accountName: name ?? this.name,
      counter: initialCount,
    }).toString();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => HOTP, null, "ROTP::HOTP"]]);
