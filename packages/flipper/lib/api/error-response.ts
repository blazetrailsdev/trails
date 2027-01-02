import { classModule } from "@blazetrails/ruby-compat/include";
import { Flipper } from "../flipper.js";

export class Error {
  /** @internal */
  private _code: number;
  /** @internal */
  private _message: string;
  /** @internal */
  private _moreInfo: string;
  readonly httpStatus: number;

  constructor(code: number, message: string, httpStatus: number) {
    this._code = code;
    this._message = message;
    this._moreInfo = "https://flippercloud.io/docs/api#error-code-reference";
    this.httpStatus = httpStatus;
  }

  asJson(): { code: number; message: string; more_info: string } {
    return {
      code: this._code,
      message: this._message,
      more_info: this._moreInfo,
    };
  }
}

export class ErrorResponse {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly Error: typeof Error = Error;

  static readonly ERRORS = Object.freeze({
    featureNotFound: new Error(1, "Feature not found.", 404),
    groupNotRegistered: new Error(2, "Group not registered.", 404),
    percentageInvalid: new Error(
      3,
      "Percentage must be a positive number less than or equal to 100.",
      422,
    ),
    flipperIdInvalid: new Error(4, "Required parameter flipper_id is missing.", 422),
    nameInvalid: new Error(5, "Required parameter name is missing.", 422),
    importInvalid: new Error(6, "Import invalid.", 422),
    expressionInvalid: new Error(7, "The provided expression was not valid.", 422),
    requestInvalid: new Error(8, "Request invalid.", 400),
    nameReserved: new Error(
      9,
      `Feature names starting with ${Flipper.RESERVED_KEY_PREFIX} are reserved for Flipper.`,
      422,
    ),
    methodNotAllowed: new Error(10, "Request method not allowed.", 405),
  });
}
