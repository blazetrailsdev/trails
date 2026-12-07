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
import * as m19 from "./encoded-token.js";
import * as m20 from "./encoded-token/claims-context.js";
import * as m21 from "./error.js";
import * as m22 from "./json.js";
import * as m23 from "./jwa.js";
import * as m24 from "./jwa/ecdsa.js";
import * as m25 from "./jwa/hmac.js";
import * as m26 from "./jwa/none.js";
import * as m27 from "./jwa/ps.js";
import * as m28 from "./jwa/rsa.js";
import * as m29 from "./jwa/signer-context.js";
import * as m30 from "./jwa/signing-algorithm.js";
import * as m31 from "./jwa/unsupported.js";
import * as m32 from "./jwa/verifier-context.js";
import * as m33 from "./jwk.js";
import * as m34 from "./jwk/ec.js";
import * as m35 from "./jwk/hmac.js";
import * as m36 from "./jwk/key-base.js";
import * as m37 from "./jwk/key-finder.js";
import * as m38 from "./jwk/kid-as-key-digest.js";
import * as m39 from "./jwk/rsa.js";
import * as m40 from "./jwk/set.js";
import * as m41 from "./jwk/thumbprint.js";
import * as m42 from "./token.js";
import * as m43 from "./version.js";

defineConstants([
  [() => m0, "Base64", "JWT::Base64"],
  [() => m21, "Base64DecodeError", "JWT::Base64DecodeError"],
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
  [() => m21, "ClaimValidationError", "JWT::ClaimValidationError"],
  [() => m14, "Configuration", "JWT::Configuration"],
  [() => m15, "Container", "JWT::Configuration::Container"],
  [() => m16, "DecodeConfiguration", "JWT::Configuration::DecodeConfiguration"],
  [() => m17, "JwkConfiguration", "JWT::Configuration::JwkConfiguration"],
  [() => m21, "DecodeError", "JWT::DecodeError"],
  [() => m18, "Encode", "JWT::Encode"],
  [() => m19, "EncodedToken", "JWT::EncodedToken"],
  [() => m20, "ClaimsContext", "JWT::EncodedToken::ClaimsContext"],
  [() => m21, "EncodeError", "JWT::EncodeError"],
  [() => m21, "Error", "JWT::Error"],
  [() => m21, "ExpiredSignature", "JWT::ExpiredSignature"],
  [() => m21, "ImmatureSignature", "JWT::ImmatureSignature"],
  [() => m21, "IncorrectAlgorithm", "JWT::IncorrectAlgorithm"],
  [() => m21, "InvalidAudError", "JWT::InvalidAudError"],
  [() => m21, "InvalidCritError", "JWT::InvalidCritError"],
  [() => m21, "InvalidIatError", "JWT::InvalidIatError"],
  [() => m21, "InvalidIssuerError", "JWT::InvalidIssuerError"],
  [() => m21, "InvalidJtiError", "JWT::InvalidJtiError"],
  [() => m21, "InvalidPayload", "JWT::InvalidPayload"],
  [() => m21, "InvalidSubError", "JWT::InvalidSubError"],
  [() => m22, "JSON", "JWT::JSON"],
  [() => m23, "JWA", "JWT::JWA"],
  [() => m24, "Ecdsa", "JWT::JWA::Ecdsa"],
  [() => m25, "Hmac", "JWT::JWA::Hmac"],
  [() => m25, "SecurityUtils", "JWT::JWA::Hmac::SecurityUtils"],
  [() => m26, "None", "JWT::JWA::None"],
  [() => m27, "Ps", "JWT::JWA::Ps"],
  [() => m28, "Rsa", "JWT::JWA::Rsa"],
  [() => m29, "SignerContext", "JWT::JWA::SignerContext"],
  [() => m30, "SigningAlgorithm", "JWT::JWA::SigningAlgorithm"],
  [() => m31, "Unsupported", "JWT::JWA::Unsupported"],
  [() => m32, "VerifierContext", "JWT::JWA::VerifierContext"],
  [() => m33, "JWK", "JWT::JWK"],
  [() => m34, "EC", "JWT::JWK::EC"],
  [() => m35, "HMAC", "JWT::JWK::HMAC"],
  [() => m36, "KeyBase", "JWT::JWK::KeyBase"],
  [() => m37, "KeyFinder", "JWT::JWK::KeyFinder"],
  [() => m38, "KidAsKeyDigest", "JWT::JWK::KidAsKeyDigest"],
  [() => m39, "RSA", "JWT::JWK::RSA"],
  [() => m40, "Set", "JWT::JWK::Set"],
  [() => m41, "Thumbprint", "JWT::JWK::Thumbprint"],
  [() => m21, "JWKError", "JWT::JWKError"],
  [() => m21, "MalformedTokenError", "JWT::MalformedTokenError"],
  [() => m21, "MissingRequiredClaim", "JWT::MissingRequiredClaim"],
  [() => m21, "SignatureError", "JWT::SignatureError"],
  [() => m42, "Token", "JWT::Token"],
  [() => m21, "TokenError", "JWT::TokenError"],
  [() => m21, "UnsupportedEcdsaCurve", "JWT::UnsupportedEcdsaCurve"],
  [() => m21, "UnsupportedKeyType", "JWT::UnsupportedKeyType"],
  [() => m21, "VerificationError", "JWT::VerificationError"],
  [() => m21, "VerificationKeyError", "JWT::VerificationKeyError"],
  [() => m43, "VERSION", "JWT::VERSION"],
]);
