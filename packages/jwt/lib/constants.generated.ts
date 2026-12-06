import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./base64.js";
import * as m1 from "./claims.js";
import * as m2 from "./claims/audience.js";
import * as m3 from "./claims/crit.js";
import * as m4 from "./claims/decode-verifier.js";
import * as m5 from "./claims/expiration.js";
import * as m6 from "./claims/issued-at.js";
import * as m7 from "./claims/issuer.js";
import * as m8 from "./claims/jwt-id.js";
import * as m9 from "./claims/not-before.js";
import * as m10 from "./claims/numeric.js";
import * as m11 from "./claims/required.js";
import * as m12 from "./claims/subject.js";
import * as m13 from "./claims/verifier.js";
import * as m14 from "./configuration.js";
import * as m15 from "./configuration/container.js";
import * as m16 from "./configuration/decode-configuration.js";
import * as m17 from "./encode.js";
import * as m18 from "./error.js";
import * as m19 from "./json.js";
import * as m20 from "./jwa.js";
import * as m21 from "./jwa/ecdsa.js";
import * as m22 from "./jwa/hmac.js";
import * as m23 from "./jwa/none.js";
import * as m24 from "./jwa/ps.js";
import * as m25 from "./jwa/rsa.js";
import * as m26 from "./jwa/signer-context.js";
import * as m27 from "./jwa/signing-algorithm.js";
import * as m28 from "./jwa/unsupported.js";
import * as m29 from "./jwa/verifier-context.js";
import * as m30 from "./token.js";
import * as m31 from "./version.js";

defineConstants([
  [() => m0, "Base64", "JWT::Base64"],
  [() => m18, "Base64DecodeError", "JWT::Base64DecodeError"],
  [() => m1, "Claims", "JWT::Claims"],
  [() => m2, "Audience", "JWT::Claims::Audience"],
  [() => m3, "Crit", "JWT::Claims::Crit"],
  [() => m4, "DecodeVerifier", "JWT::Claims::DecodeVerifier"],
  [() => m1, "Error", "JWT::Claims::Error"],
  [() => m5, "Expiration", "JWT::Claims::Expiration"],
  [() => m6, "IssuedAt", "JWT::Claims::IssuedAt"],
  [() => m7, "Issuer", "JWT::Claims::Issuer"],
  [() => m8, "JwtId", "JWT::Claims::JwtId"],
  [() => m9, "NotBefore", "JWT::Claims::NotBefore"],
  [() => m10, "Numeric", "JWT::Claims::Numeric"],
  [() => m11, "Required", "JWT::Claims::Required"],
  [() => m12, "Subject", "JWT::Claims::Subject"],
  [() => m4, "VerificationContext", "JWT::Claims::VerificationContext"],
  [() => m13, "Verifier", "JWT::Claims::Verifier"],
  [() => m18, "ClaimValidationError", "JWT::ClaimValidationError"],
  [() => m14, "Configuration", "JWT::Configuration"],
  [() => m15, "Container", "JWT::Configuration::Container"],
  [() => m16, "DecodeConfiguration", "JWT::Configuration::DecodeConfiguration"],
  [() => m18, "DecodeError", "JWT::DecodeError"],
  [() => m17, "Encode", "JWT::Encode"],
  [() => m18, "EncodeError", "JWT::EncodeError"],
  [() => m18, "Error", "JWT::Error"],
  [() => m18, "ExpiredSignature", "JWT::ExpiredSignature"],
  [() => m18, "ImmatureSignature", "JWT::ImmatureSignature"],
  [() => m18, "IncorrectAlgorithm", "JWT::IncorrectAlgorithm"],
  [() => m18, "InvalidAudError", "JWT::InvalidAudError"],
  [() => m18, "InvalidCritError", "JWT::InvalidCritError"],
  [() => m18, "InvalidIatError", "JWT::InvalidIatError"],
  [() => m18, "InvalidIssuerError", "JWT::InvalidIssuerError"],
  [() => m18, "InvalidJtiError", "JWT::InvalidJtiError"],
  [() => m18, "InvalidPayload", "JWT::InvalidPayload"],
  [() => m18, "InvalidSubError", "JWT::InvalidSubError"],
  [() => m19, "JSON", "JWT::JSON"],
  [() => m20, "JWA", "JWT::JWA"],
  [() => m21, "Ecdsa", "JWT::JWA::Ecdsa"],
  [() => m22, "Hmac", "JWT::JWA::Hmac"],
  [() => m22, "SecurityUtils", "JWT::JWA::Hmac::SecurityUtils"],
  [() => m23, "None", "JWT::JWA::None"],
  [() => m24, "Ps", "JWT::JWA::Ps"],
  [() => m25, "Rsa", "JWT::JWA::Rsa"],
  [() => m26, "SignerContext", "JWT::JWA::SignerContext"],
  [() => m27, "SigningAlgorithm", "JWT::JWA::SigningAlgorithm"],
  [() => m28, "Unsupported", "JWT::JWA::Unsupported"],
  [() => m29, "VerifierContext", "JWT::JWA::VerifierContext"],
  [() => m18, "MalformedTokenError", "JWT::MalformedTokenError"],
  [() => m18, "MissingRequiredClaim", "JWT::MissingRequiredClaim"],
  [() => m18, "SignatureError", "JWT::SignatureError"],
  [() => m30, "Token", "JWT::Token"],
  [() => m18, "TokenError", "JWT::TokenError"],
  [() => m18, "UnsupportedEcdsaCurve", "JWT::UnsupportedEcdsaCurve"],
  [() => m18, "VerificationError", "JWT::VerificationError"],
  [() => m18, "VerificationKeyError", "JWT::VerificationKeyError"],
  [() => m31, "VERSION", "JWT::VERSION"],
]);
