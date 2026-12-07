import { JWT as JWTSeat } from "./namespaces.js";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class Error extends StandardError {}

export class EncodeError extends Error {}

export class DecodeError extends Error {}

export class TokenError extends DecodeError {}

export class MalformedTokenError extends TokenError {}

export class Base64DecodeError extends MalformedTokenError {}

export class SignatureError extends TokenError {}

export class VerificationError extends SignatureError {}

export class VerificationKeyError extends VerificationError {}

export class IncorrectAlgorithm extends SignatureError {}

export class UnsupportedEcdsaCurve extends IncorrectAlgorithm {}

export class ClaimValidationError extends TokenError {}

export class ExpiredSignature extends ClaimValidationError {}

export class ImmatureSignature extends ClaimValidationError {}

export class InvalidIssuerError extends ClaimValidationError {}

export class InvalidIatError extends ClaimValidationError {}

export class InvalidAudError extends ClaimValidationError {}

export class InvalidSubError extends ClaimValidationError {}

export class InvalidCritError extends ClaimValidationError {}

export class InvalidJtiError extends ClaimValidationError {}

export class InvalidPayload extends ClaimValidationError {}

export class MissingRequiredClaim extends ClaimValidationError {}

export class JWKError extends DecodeError {}

export class UnsupportedKeyType extends JWKError {}

JWTSeat.Base64DecodeError = Base64DecodeError;
JWTSeat.ClaimValidationError = ClaimValidationError;
JWTSeat.DecodeError = DecodeError;
JWTSeat.EncodeError = EncodeError;
JWTSeat.Error = Error;
JWTSeat.IncorrectAlgorithm = IncorrectAlgorithm;
JWTSeat.ExpiredSignature = ExpiredSignature;
JWTSeat.ImmatureSignature = ImmatureSignature;
JWTSeat.InvalidIssuerError = InvalidIssuerError;
JWTSeat.InvalidIatError = InvalidIatError;
JWTSeat.InvalidAudError = InvalidAudError;
JWTSeat.InvalidSubError = InvalidSubError;
JWTSeat.InvalidCritError = InvalidCritError;
JWTSeat.InvalidJtiError = InvalidJtiError;
JWTSeat.InvalidPayload = InvalidPayload;
JWTSeat.MissingRequiredClaim = MissingRequiredClaim;
JWTSeat.JWKError = JWKError;
JWTSeat.MalformedTokenError = MalformedTokenError;
JWTSeat.SignatureError = SignatureError;
JWTSeat.TokenError = TokenError;
JWTSeat.UnsupportedEcdsaCurve = UnsupportedEcdsaCurve;
JWTSeat.UnsupportedKeyType = UnsupportedKeyType;
JWTSeat.VerificationError = VerificationError;
JWTSeat.VerificationKeyError = VerificationKeyError;
