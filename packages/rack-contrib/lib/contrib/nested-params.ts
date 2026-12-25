import {
  parseNestedQuery,
  Rack,
  type RackApp,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { rbProcCall, rtest } from "@blazetrails/ruby-compat/object";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";

export class NestedParams {
  static readonly CONTENT_TYPE = "CONTENT_TYPE";
  static readonly POST_BODY = "rack.input";
  static readonly FORM_INPUT = "rack.request.form_input";
  static readonly FORM_HASH = "rack.request.form_hash";
  static readonly FORM_VARS = "rack.request.form_vars";

  static readonly URL_ENCODED = "application/x-www-form-urlencoded";

  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const { CONTENT_TYPE, POST_BODY, FORM_INPUT, FORM_HASH, FORM_VARS, URL_ENCODED } = NestedParams;
    const formVars = env[FORM_VARS];
    if (rtest(formVars)) {
      parseNestedQuery(formVars as string);
    } else if (env[CONTENT_TYPE] === URL_ENCODED) {
      const postBody = env[POST_BODY] as { read(): string | Uint8Array; rewind(): unknown };
      env[FORM_INPUT] = postBody;
      const query = postBody.read();
      env[FORM_HASH] = parseNestedQuery(typeof query === "string" ? query : strNew(query));
      postBody.rewind();
    }
    return (await rbProcCall(this._app, env)) as RackResponse;
  }
}

Rack.NestedParams = NestedParams;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    NestedParams?: typeof NestedParams;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => NestedParams, null, "Rack::NestedParams"]]);
