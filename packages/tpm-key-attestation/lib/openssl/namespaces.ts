import { constSet } from "@blazetrails/ruby-compat/include";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import type { ECDSA } from "./signature-algorithm/ecdsa.js";
import type { Error } from "./signature-algorithm/error.js";
import type {
  Base,
  SignatureVerificationError,
  UnsupportedParameterError,
  VerifyKeyError,
} from "./signature-algorithm/base.js";
import type { RSA } from "./signature-algorithm/rsa.js";
import type { RSAPKCS1 } from "./signature-algorithm/rsapkcs1.js";
import type { RSAPSS } from "./signature-algorithm/rsapss.js";
import type { VERSION } from "./signature-algorithm/version.js";

export const SignatureAlgorithm = { name: "OpenSSL::SignatureAlgorithm" } as {
  readonly name: string;
  Error: typeof Error;
  SignatureVerificationError: typeof SignatureVerificationError;
  UnsupportedParameterError: typeof UnsupportedParameterError;
  VerifyKeyError: typeof VerifyKeyError;
  Base: typeof Base;
  ECDSA: typeof ECDSA;
  RSA: typeof RSA;
  RSAPKCS1: typeof RSAPKCS1;
  RSAPSS: typeof RSAPSS;
  VERSION: typeof VERSION;
};

constSet(OpenSSL, "SignatureAlgorithm", SignatureAlgorithm);
