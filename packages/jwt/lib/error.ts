import { StandardError } from "@blazetrails/ruby-compat";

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
