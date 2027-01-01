import "../constants.url-validator.generated.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { HTTPS } from "@blazetrails/ruby-compat/uri";
import { InvalidURIError, kernelURI } from "@blazetrails/ruby-compat/uri/common";

export class UrlValidator {
  static validate(value: unknown): string {
    try {
      const url = rbObjAsString(value);
      const uri = kernelURI(url);

      if (uri instanceof HTTPS && (uri.host ?? "") !== "") return url;

      return this.raiseInvalidUrl(value);
    } catch (error) {
      if (!(error instanceof InvalidURIError)) throw error;
      return this.raiseInvalidUrl(value);
    }
  }

  /** @internal */
  private static raiseInvalidUrl(value: unknown): never {
    throw new ArgumentError(
      `Flipper::Cloud url must use https but was ${rbInspect(value)}. ` +
        "https is required so your token is never sent in cleartext.",
    );
  }
}
