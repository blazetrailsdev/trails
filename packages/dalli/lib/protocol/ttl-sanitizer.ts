import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { Dalli } from "../dalli.js";

export class TtlSanitizer {
  static readonly MAX_ACCEPTABLE_EXPIRATION_INTERVAL = 30 * 24 * 60 * 60;

  static readonly MIN_EXPIRATION_TIME = -(2 ** 31);
  static readonly MAX_EXPIRATION_TIME = 2 ** 31 - 1;

  static sanitize(ttl: unknown): number {
    const ttlAsI = Number(typeof ttl === "string" ? kernelInteger(ttl, 10) : toI(ttl));
    if (TtlSanitizer.isLessThanMaxExpirationInterval(ttlAsI)) return ttlAsI;

    return TtlSanitizer.asTimestamp(ttlAsI);
  }

  static isLessThanMaxExpirationInterval(ttlAsI: number): boolean {
    return ttlAsI <= TtlSanitizer.MAX_ACCEPTABLE_EXPIRATION_INTERVAL;
  }

  static asTimestamp(ttlAsI: number): number {
    const now = TtlSanitizer.currentTimestamp();
    if (ttlAsI > now) return ttlAsI;

    Dalli.logger().debug(
      `Expiration interval (${ttlAsI}) too long for Memcached ` +
        "and too short to be a future timestamp, converting to an expiration timestamp",
    );
    return now + ttlAsI;
  }

  static currentTimestamp(): number {
    return Math.trunc(Date.now() / 1000);
  }
}

Dalli.Protocol.TtlSanitizer = TtlSanitizer;
