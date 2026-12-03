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

export class InvalidPayload extends ClaimValidationError {}

JWTSeat.Base64DecodeError = Base64DecodeError;
JWTSeat.ClaimValidationError = ClaimValidationError;
JWTSeat.DecodeError = DecodeError;
JWTSeat.EncodeError = EncodeError;
JWTSeat.Error = Error;
JWTSeat.IncorrectAlgorithm = IncorrectAlgorithm;
JWTSeat.InvalidPayload = InvalidPayload;
JWTSeat.MalformedTokenError = MalformedTokenError;
JWTSeat.SignatureError = SignatureError;
JWTSeat.TokenError = TokenError;
JWTSeat.UnsupportedEcdsaCurve = UnsupportedEcdsaCurve;
JWTSeat.VerificationError = VerificationError;
JWTSeat.VerificationKeyError = VerificationKeyError;
