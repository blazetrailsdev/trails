import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./base64.js";
import * as m1 from "./claims/numeric.js";
import * as m2 from "./claims/verifier.js";
import * as m3 from "./configuration.js";
import * as m4 from "./configuration/container.js";
import * as m5 from "./configuration/decode-configuration.js";
import * as m6 from "./encode.js";
import * as m7 from "./error.js";
import * as m8 from "./json.js";
import * as m9 from "./jwa.js";
import * as m10 from "./jwa/ecdsa.js";
import * as m11 from "./jwa/hmac.js";
import * as m12 from "./jwa/none.js";
import * as m13 from "./jwa/ps.js";
import * as m14 from "./jwa/rsa.js";
import * as m15 from "./jwa/signer-context.js";
import * as m16 from "./jwa/signing-algorithm.js";
import * as m17 from "./jwa/unsupported.js";
import * as m18 from "./jwa/verifier-context.js";
import * as m19 from "./token.js";
import * as m20 from "./version.js";

defineConstants([
  [() => m0, "Base64", "JWT::Base64"],
  [() => m7, "Base64DecodeError", "JWT::Base64DecodeError"],
  [() => m1, "Numeric", "JWT::Claims::Numeric"],
  [() => m2, "Verifier", "JWT::Claims::Verifier"],
  [() => m7, "ClaimValidationError", "JWT::ClaimValidationError"],
  [() => m3, "Configuration", "JWT::Configuration"],
  [() => m4, "Container", "JWT::Configuration::Container"],
  [() => m5, "DecodeConfiguration", "JWT::Configuration::DecodeConfiguration"],
  [() => m7, "DecodeError", "JWT::DecodeError"],
  [() => m6, "Encode", "JWT::Encode"],
  [() => m7, "EncodeError", "JWT::EncodeError"],
  [() => m7, "Error", "JWT::Error"],
  [() => m7, "IncorrectAlgorithm", "JWT::IncorrectAlgorithm"],
  [() => m7, "InvalidPayload", "JWT::InvalidPayload"],
  [() => m8, "JSON", "JWT::JSON"],
  [() => m9, "JWA", "JWT::JWA"],
  [() => m10, "Ecdsa", "JWT::JWA::Ecdsa"],
  [() => m11, "Hmac", "JWT::JWA::Hmac"],
  [() => m11, "SecurityUtils", "JWT::JWA::Hmac::SecurityUtils"],
  [() => m12, "None", "JWT::JWA::None"],
  [() => m13, "Ps", "JWT::JWA::Ps"],
  [() => m14, "Rsa", "JWT::JWA::Rsa"],
  [() => m15, "SignerContext", "JWT::JWA::SignerContext"],
  [() => m16, "SigningAlgorithm", "JWT::JWA::SigningAlgorithm"],
  [() => m17, "Unsupported", "JWT::JWA::Unsupported"],
  [() => m18, "VerifierContext", "JWT::JWA::VerifierContext"],
  [() => m7, "MalformedTokenError", "JWT::MalformedTokenError"],
  [() => m7, "SignatureError", "JWT::SignatureError"],
  [() => m19, "Token", "JWT::Token"],
  [() => m7, "TokenError", "JWT::TokenError"],
  [() => m7, "UnsupportedEcdsaCurve", "JWT::UnsupportedEcdsaCurve"],
  [() => m7, "VerificationError", "JWT::VerificationError"],
  [() => m7, "VerificationKeyError", "JWT::VerificationKeyError"],
  [() => m20, "VERSION", "JWT::VERSION"],
]);
