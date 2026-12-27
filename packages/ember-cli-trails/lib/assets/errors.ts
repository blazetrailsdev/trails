import "../constants.errors.generated.js";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class BuildError extends StandardError {}

export class NotSupportedError extends StandardError {}
