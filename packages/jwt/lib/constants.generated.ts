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
import * as m18 from "./decode.js";
import * as m19 from "./encode.js";
import * as m20 from "./encoded-token.js";
import * as m21 from "./encoded-token/claims-context.js";
import * as m22 from "./error.js";
import * as m23 from "./json.js";
import * as m24 from "./jwa.js";
import * as m25 from "./jwa/ecdsa.js";
import * as m26 from "./jwa/hmac.js";
import * as m27 from "./jwa/none.js";
import * as m28 from "./jwa/ps.js";
import * as m29 from "./jwa/rsa.js";
import * as m30 from "./jwa/signer-context.js";
import * as m31 from "./jwa/signing-algorithm.js";
import * as m32 from "./jwa/unsupported.js";
import * as m33 from "./jwa/verifier-context.js";
import * as m34 from "./jwk.js";
import * as m35 from "./jwk/ec.js";
import * as m36 from "./jwk/hmac.js";
import * as m37 from "./jwk/key-base.js";
import * as m38 from "./jwk/key-finder.js";
import * as m39 from "./jwk/kid-as-key-digest.js";
import * as m40 from "./jwk/rsa.js";
import * as m41 from "./jwk/set.js";
import * as m42 from "./jwk/thumbprint.js";
import * as m43 from "./token.js";
import * as m44 from "./version.js";
import * as m45 from "./x5c-key-finder.js";

defineConstants([
  [() => m0, "Base64", "JWT::Base64"],
  [() => m22, "Base64DecodeError", "JWT::Base64DecodeError"],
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
  [() => m22, "ClaimValidationError", "JWT::ClaimValidationError"],
  [() => m14, "Configuration", "JWT::Configuration"],
  [() => m15, "Container", "JWT::Configuration::Container"],
  [() => m16, "DecodeConfiguration", "JWT::Configuration::DecodeConfiguration"],
  [() => m17, "JwkConfiguration", "JWT::Configuration::JwkConfiguration"],
  [() => m18, "Decode", "JWT::Decode"],
  [() => m22, "DecodeError", "JWT::DecodeError"],
  [() => m19, "Encode", "JWT::Encode"],
  [() => m20, "EncodedToken", "JWT::EncodedToken"],
  [() => m21, "ClaimsContext", "JWT::EncodedToken::ClaimsContext"],
  [() => m22, "EncodeError", "JWT::EncodeError"],
  [() => m22, "Error", "JWT::Error"],
  [() => m22, "ExpiredSignature", "JWT::ExpiredSignature"],
  [() => m22, "ImmatureSignature", "JWT::ImmatureSignature"],
  [() => m22, "IncorrectAlgorithm", "JWT::IncorrectAlgorithm"],
  [() => m22, "InvalidAudError", "JWT::InvalidAudError"],
  [() => m22, "InvalidCritError", "JWT::InvalidCritError"],
  [() => m22, "InvalidIatError", "JWT::InvalidIatError"],
  [() => m22, "InvalidIssuerError", "JWT::InvalidIssuerError"],
  [() => m22, "InvalidJtiError", "JWT::InvalidJtiError"],
  [() => m22, "InvalidPayload", "JWT::InvalidPayload"],
  [() => m22, "InvalidSubError", "JWT::InvalidSubError"],
  [() => m23, "JSON", "JWT::JSON"],
  [() => m24, "JWA", "JWT::JWA"],
  [() => m25, "Ecdsa", "JWT::JWA::Ecdsa"],
  [() => m26, "Hmac", "JWT::JWA::Hmac"],
  [() => m26, "SecurityUtils", "JWT::JWA::Hmac::SecurityUtils"],
  [() => m27, "None", "JWT::JWA::None"],
  [() => m28, "Ps", "JWT::JWA::Ps"],
  [() => m29, "Rsa", "JWT::JWA::Rsa"],
  [() => m30, "SignerContext", "JWT::JWA::SignerContext"],
  [() => m31, "SigningAlgorithm", "JWT::JWA::SigningAlgorithm"],
  [() => m32, "Unsupported", "JWT::JWA::Unsupported"],
  [() => m33, "VerifierContext", "JWT::JWA::VerifierContext"],
  [() => m34, "JWK", "JWT::JWK"],
  [() => m35, "EC", "JWT::JWK::EC"],
  [() => m36, "HMAC", "JWT::JWK::HMAC"],
  [() => m37, "KeyBase", "JWT::JWK::KeyBase"],
  [() => m38, "KeyFinder", "JWT::JWK::KeyFinder"],
  [() => m39, "KidAsKeyDigest", "JWT::JWK::KidAsKeyDigest"],
  [() => m40, "RSA", "JWT::JWK::RSA"],
  [() => m41, "Set", "JWT::JWK::Set"],
  [() => m42, "Thumbprint", "JWT::JWK::Thumbprint"],
  [() => m22, "JWKError", "JWT::JWKError"],
  [() => m22, "MalformedTokenError", "JWT::MalformedTokenError"],
  [() => m22, "MissingRequiredClaim", "JWT::MissingRequiredClaim"],
  [() => m22, "SignatureError", "JWT::SignatureError"],
  [() => m43, "Token", "JWT::Token"],
  [() => m22, "TokenError", "JWT::TokenError"],
  [() => m22, "UnsupportedEcdsaCurve", "JWT::UnsupportedEcdsaCurve"],
  [() => m22, "UnsupportedKeyType", "JWT::UnsupportedKeyType"],
  [() => m22, "VerificationError", "JWT::VerificationError"],
  [() => m22, "VerificationKeyError", "JWT::VerificationKeyError"],
  [() => m44, "VERSION", "JWT::VERSION"],
  [() => m45, "X5cKeyFinder", "JWT::X5cKeyFinder"],
]);
