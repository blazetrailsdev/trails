import "../../constants.http-error.generated.js";
import type { Net } from "@blazetrails/ruby-compat/net/protocol";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Typecast } from "../../typecast.js";

type HTTPResponse = InstanceType<typeof Net.HTTPResponse>;

export class Error extends StandardError {
  readonly response: HTTPResponse;

  constructor(response: HTTPResponse) {
    let message = `Failed with status: ${response.code}`;

    try {
      const data = Typecast.fromJson(response.body as Uint8Array | null) as Record<string, unknown>;

      const errorMessage = data.message;
      if (errorMessage != null && errorMessage !== false) {
        message += `\n\n${rbObjAsString(data.message)}`;
      }

      const moreInfo = data.more_info;
      if (moreInfo != null && moreInfo !== false) {
        message += `\n${rbObjAsString(data.more_info)}`;
      }
    } catch (e) {
      void e;
    }

    super(message);
    this.response = response;
  }
}
