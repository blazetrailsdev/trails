import { StandardError } from "@blazetrails/ruby-compat/standard-error";

/** @noRailsEquivalent PERMANENT */
export class Exception extends StandardError {}

/** @noRailsEquivalent PERMANENT */
export class HttpError extends Exception {
  readonly status: number;

  /** @noRailsEquivalent PERMANENT */
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** @noRailsEquivalent PERMANENT */
export class BadRequest extends HttpError {}

/** @noRailsEquivalent PERMANENT */
export class Unauthorized extends HttpError {}

/** @noRailsEquivalent PERMANENT */
export class Forbidden extends HttpError {}

/** @noRailsEquivalent PERMANENT */
export class DiscoveryFailed extends Exception {}
