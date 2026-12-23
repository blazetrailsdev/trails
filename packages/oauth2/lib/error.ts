import { aryJoin } from "@blazetrails/ruby-compat/array";
import { Hash, hashAref } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import {
  isPlainHash,
  rbCheckFuncall,
  rbObjAsString,
  rbObjRespondTo,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import { stringValue } from "@blazetrails/ruby-compat/string/support";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";

export class Error extends StandardError {
  readonly response: unknown;
  readonly body: unknown;
  readonly code: unknown;
  readonly description: unknown;

  constructor(response: unknown) {
    super();
    this.response = response;
    this.code = null;
    this.description = null;
    if (!isPlainHash(response) && rbObjRespondTo(response, "parsed")) {
      const parsedResponse = rbCheckFuncall(response, "parsed");
      if (rbObjIsKindOf(parsedResponse, Hash)) {
        this.code = hashAref(parsedResponse as object, "error");
        this.description = hashAref(parsedResponse as object, "error_description");
      }
    } else if (rbObjIsKindOf(response, Hash)) {
      this.code = hashAref(response as object, "error");
      this.description = hashAref(response as object, "error_description");
    }
    this.body =
      !isPlainHash(response) && rbObjRespondTo(response, "body")
        ? rbCheckFuncall(response, "body")
        : this.response;
    const messageOpts = this.parseErrorDescription(this.code, this.description);
    this.message = this.errorMessage(this.body, messageOpts);
  }

  /** @internal */
  private errorMessage(responseBody: unknown, opts: { errorDescription?: string } = {}): string {
    const lines: unknown[] = [];
    const errorDescription = opts.errorDescription;

    if (errorDescription != null) lines.push(errorDescription);

    let errorString: unknown;
    if (
      (typeof responseBody === "string" || responseBody instanceof Uint8Array) &&
      typeof errorDescription === "string"
    ) {
      const scriptEncoding = rbObjEncoding(errorDescription);
      errorString = encode(responseBody, scriptEncoding, {
        invalid: ":replace",
        undef: ":replace",
      });
    } else {
      errorString = responseBody;
    }

    lines.push(errorString);

    return aryJoin(lines, "\n");
  }

  /** @internal */
  private parseErrorDescription(
    code: unknown,
    description: unknown,
  ): { errorDescription?: string } {
    if (!(rtest(code) || rtest(description))) return {};

    let errorDescription = "";
    if (rtest(code)) errorDescription += `${rbObjAsString(code)}: `;
    if (rtest(description)) errorDescription += stringValue(description);

    return { errorDescription };
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Error, null, "OAuth2::Error"]]);
