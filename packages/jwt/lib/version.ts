import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { JWT as JWTSeat } from "./namespaces.js";

export const VERSION = "3.3.1";

export function isOpenssl3(): boolean {
  if (OpenSSL.OPENSSL_VERSION.includes("LibreSSL")) return false;

  return 3 * 0x10000000 <= OpenSSL.OPENSSL_VERSION_NUMBER;
}

JWTSeat.VERSION = VERSION;
JWTSeat.isOpenssl3 = isOpenssl3;
