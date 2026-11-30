import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./base64.js";
import * as m1 from "./claims/numeric.js";
import * as m2 from "./claims/verifier.js";
import * as m3 from "./encode.js";
import * as m4 from "./error.js";
import * as m5 from "./json.js";
import * as m6 from "./jwa.js";
import * as m7 from "./jwa/ecdsa.js";
import * as m8 from "./jwa/signer-context.js";
import * as m9 from "./jwa/signing-algorithm.js";
import * as m10 from "./jwa/unsupported.js";
import * as m11 from "./token.js";
import * as m12 from "./version.js";

defineConstants([
  [() => m0, "Base64", "JWT::Base64"],
  [() => m4, "Base64DecodeError", "JWT::Base64DecodeError"],
  [() => m1, "Numeric", "JWT::Claims::Numeric"],
  [() => m2, "Verifier", "JWT::Claims::Verifier"],
  [() => m4, "ClaimValidationError", "JWT::ClaimValidationError"],
  [() => m4, "DecodeError", "JWT::DecodeError"],
  [() => m3, "Encode", "JWT::Encode"],
  [() => m4, "EncodeError", "JWT::EncodeError"],
  [() => m4, "Error", "JWT::Error"],
  [() => m4, "IncorrectAlgorithm", "JWT::IncorrectAlgorithm"],
  [() => m4, "InvalidPayload", "JWT::InvalidPayload"],
  [() => m5, "JSON", "JWT::JSON"],
  [() => m6, "JWA", "JWT::JWA"],
  [() => m7, "Ecdsa", "JWT::JWA::Ecdsa"],
  [() => m8, "SignerContext", "JWT::JWA::SignerContext"],
  [() => m9, "SigningAlgorithm", "JWT::JWA::SigningAlgorithm"],
  [() => m10, "Unsupported", "JWT::JWA::Unsupported"],
  [() => m4, "MalformedTokenError", "JWT::MalformedTokenError"],
  [() => m4, "SignatureError", "JWT::SignatureError"],
  [() => m11, "Token", "JWT::Token"],
  [() => m4, "TokenError", "JWT::TokenError"],
  [() => m4, "UnsupportedEcdsaCurve", "JWT::UnsupportedEcdsaCurve"],
  [() => m4, "VerificationError", "JWT::VerificationError"],
  [() => m4, "VerificationKeyError", "JWT::VerificationKeyError"],
  [() => m12, "VERSION", "JWT::VERSION"],
]);
