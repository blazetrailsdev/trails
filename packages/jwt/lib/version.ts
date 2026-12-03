import { Gem } from "@blazetrails/ruby-compat/gem";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { JWT as JWTSeat } from "./namespaces.js";

export function gemVersion(): InstanceType<typeof Gem.Version> {
  return new Gem.Version(VERSION.STRING);
}

const MAJOR = 3;
const MINOR = 3;
const TINY = 1;
const PRE: string | null = null;

export const VERSION = Object.freeze({
  MAJOR,
  MINOR,
  TINY,
  PRE,
  STRING: [MAJOR, MINOR, TINY, PRE].filter((x) => x != null).join("."),
});

export function isOpenssl3(): boolean {
  if (OpenSSL.OPENSSL_VERSION.includes("LibreSSL")) return false;

  return 3 * 0x10000000 <= OpenSSL.OPENSSL_VERSION_NUMBER;
}

let _opensslVersion: InstanceType<typeof Gem.Version> | undefined;

export function opensslVersion(): InstanceType<typeof Gem.Version> {
  return (_opensslVersion ??= new Gem.Version(OpenSSL.VERSION));
}

JWTSeat.VERSION = VERSION;
JWTSeat.opensslVersion = opensslVersion;
JWTSeat.gemVersion = gemVersion;
JWTSeat.isOpenssl3 = isOpenssl3;
