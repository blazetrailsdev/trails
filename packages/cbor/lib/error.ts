import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { CBOR } from "./namespaces.js";

export class UnpackError extends StandardError {}

export class MalformedFormatError extends UnpackError {}

export class StackError extends UnpackError {}

export class TypeError extends StandardError {}

CBOR.UnpackError = UnpackError;
CBOR.MalformedFormatError = MalformedFormatError;
CBOR.StackError = StackError;
CBOR.TypeError = TypeError;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => MalformedFormatError, null, "CBOR::MalformedFormatError"],
  [() => StackError, null, "CBOR::StackError"],
  [() => TypeError, null, "CBOR::TypeError"],
  [() => UnpackError, null, "CBOR::UnpackError"],
]);
