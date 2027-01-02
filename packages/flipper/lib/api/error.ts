import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class Error extends StandardError {}

export class RequestMethodNotSupported extends Error {}
