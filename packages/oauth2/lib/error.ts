import { aryJoin } from "@blazetrails/ruby-compat/array";
import { Hash, hashAref } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import { rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";

export class Error extends StandardError {
  readonly response: unknown;
  readonly body: unknown;
  readonly code: string | null;
  readonly description: string | null;

  constructor(response: unknown) {
    super();
    this.response = response;
    this.code = null;
    this.description = null;
    if (rbObjRespondTo(response, "parsed")) {
      const parsedResponse = (response as { parsed(): unknown }).parsed();
      if (rbObjIsKindOf(parsedResponse, Hash)) {
        this.code = hashAref(parsedResponse as object, "error") as string | null;
        this.description = hashAref(parsedResponse as object, "error_description") as string | null;
      }
    } else if (rbObjIsKindOf(response, Hash)) {
      this.code = hashAref(response as object, "error") as string | null;
      this.description = hashAref(response as object, "error_description") as string | null;
    }
    this.body = rbObjRespondTo(response, "body")
      ? (response as { body(): unknown }).body()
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
    code: string | null,
    description: string | null,
  ): { errorDescription?: string } {
    if (!(code != null || description != null)) return {};

    let errorDescription = "";
    if (code != null) errorDescription += `${code}: `;
    if (description != null) errorDescription += description;

    return { errorDescription };
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Error, null, "OAuth2::Error"]]);
