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
import * as m17 from "./configuration/jwk-configuration.js";
import * as m18 from "./encode.js";
import * as m19 from "./error.js";
import * as m20 from "./json.js";
import * as m21 from "./jwa.js";
import * as m22 from "./jwa/ecdsa.js";
import * as m23 from "./jwa/hmac.js";
import * as m24 from "./jwa/none.js";
import * as m25 from "./jwa/ps.js";
import * as m26 from "./jwa/rsa.js";
import * as m27 from "./jwa/signer-context.js";
import * as m28 from "./jwa/signing-algorithm.js";
import * as m29 from "./jwa/unsupported.js";
import * as m30 from "./jwa/verifier-context.js";
import * as m31 from "./jwk.js";
import * as m32 from "./jwk/ec.js";
import * as m33 from "./jwk/hmac.js";
import * as m34 from "./jwk/key-base.js";
import * as m35 from "./jwk/kid-as-key-digest.js";
import * as m36 from "./jwk/thumbprint.js";
import * as m37 from "./token.js";
import * as m38 from "./version.js";

defineConstants([
  [() => m0, "Base64", "JWT::Base64"],
  [() => m19, "Base64DecodeError", "JWT::Base64DecodeError"],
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
  [() => m19, "ClaimValidationError", "JWT::ClaimValidationError"],
  [() => m14, "Configuration", "JWT::Configuration"],
  [() => m15, "Container", "JWT::Configuration::Container"],
  [() => m16, "DecodeConfiguration", "JWT::Configuration::DecodeConfiguration"],
  [() => m17, "JwkConfiguration", "JWT::Configuration::JwkConfiguration"],
  [() => m19, "DecodeError", "JWT::DecodeError"],
  [() => m18, "Encode", "JWT::Encode"],
  [() => m19, "EncodeError", "JWT::EncodeError"],
  [() => m19, "Error", "JWT::Error"],
  [() => m19, "ExpiredSignature", "JWT::ExpiredSignature"],
  [() => m19, "ImmatureSignature", "JWT::ImmatureSignature"],
  [() => m19, "IncorrectAlgorithm", "JWT::IncorrectAlgorithm"],
  [() => m19, "InvalidAudError", "JWT::InvalidAudError"],
  [() => m19, "InvalidCritError", "JWT::InvalidCritError"],
  [() => m19, "InvalidIatError", "JWT::InvalidIatError"],
  [() => m19, "InvalidIssuerError", "JWT::InvalidIssuerError"],
  [() => m19, "InvalidJtiError", "JWT::InvalidJtiError"],
  [() => m19, "InvalidPayload", "JWT::InvalidPayload"],
  [() => m19, "InvalidSubError", "JWT::InvalidSubError"],
  [() => m20, "JSON", "JWT::JSON"],
  [() => m21, "JWA", "JWT::JWA"],
  [() => m22, "Ecdsa", "JWT::JWA::Ecdsa"],
  [() => m23, "Hmac", "JWT::JWA::Hmac"],
  [() => m23, "SecurityUtils", "JWT::JWA::Hmac::SecurityUtils"],
  [() => m24, "None", "JWT::JWA::None"],
  [() => m25, "Ps", "JWT::JWA::Ps"],
  [() => m26, "Rsa", "JWT::JWA::Rsa"],
  [() => m27, "SignerContext", "JWT::JWA::SignerContext"],
  [() => m28, "SigningAlgorithm", "JWT::JWA::SigningAlgorithm"],
  [() => m29, "Unsupported", "JWT::JWA::Unsupported"],
  [() => m30, "VerifierContext", "JWT::JWA::VerifierContext"],
  [() => m31, "JWK", "JWT::JWK"],
  [() => m32, "EC", "JWT::JWK::EC"],
  [() => m33, "HMAC", "JWT::JWK::HMAC"],
  [() => m34, "KeyBase", "JWT::JWK::KeyBase"],
  [() => m35, "KidAsKeyDigest", "JWT::JWK::KidAsKeyDigest"],
  [() => m36, "Thumbprint", "JWT::JWK::Thumbprint"],
  [() => m19, "JWKError", "JWT::JWKError"],
  [() => m19, "MalformedTokenError", "JWT::MalformedTokenError"],
  [() => m19, "MissingRequiredClaim", "JWT::MissingRequiredClaim"],
  [() => m19, "SignatureError", "JWT::SignatureError"],
  [() => m37, "Token", "JWT::Token"],
  [() => m19, "TokenError", "JWT::TokenError"],
  [() => m19, "UnsupportedEcdsaCurve", "JWT::UnsupportedEcdsaCurve"],
  [() => m19, "UnsupportedKeyType", "JWT::UnsupportedKeyType"],
  [() => m19, "VerificationError", "JWT::VerificationError"],
  [() => m19, "VerificationKeyError", "JWT::VerificationKeyError"],
  [() => m38, "VERSION", "JWT::VERSION"],
]);
