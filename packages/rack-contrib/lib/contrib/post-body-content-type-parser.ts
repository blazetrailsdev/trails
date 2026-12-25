import { Rack, Request, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { JSON } from "@blazetrails/ruby-compat/json";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";

type Parser = (body: string | Uint8Array) => unknown;
type Input = { read(): string | Uint8Array; rewind?(): unknown };

export class PostBodyContentTypeParser {
  static readonly CONTENT_TYPE = "CONTENT_TYPE";
  static readonly POST_BODY = "rack.input";
  static readonly FORM_INPUT = "rack.request.form_input";
  static readonly FORM_HASH = "rack.request.form_hash";

  static readonly APPLICATION_JSON = "application/json";

  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _block: Parser;

  /** @missingRailsArgs parse — PERMANENT */
  constructor(app: RackApp, block?: Parser) {
    warn(
      "[DEPRECATION] `PostBodyContentTypeParser` is deprecated. Use `JSONBodyParser` as a drop-in replacement.",
    );
    this._app = app;
    this._block = block ?? ((body) => JSON.parse(body));
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const { APPLICATION_JSON, POST_BODY, FORM_HASH, FORM_INPUT } = PostBodyContentTypeParser;
    try {
      let body: string | Uint8Array;
      if (
        new Request(env).mediaType === APPLICATION_JSON &&
        (body = (env[POST_BODY] as Input).read()).length !== 0
      ) {
        if (rbObjRespondTo(env[POST_BODY], "rewind")) (env[POST_BODY] as Input).rewind!();
        Object.assign(env, {
          [FORM_HASH]: await this._block(body),
          [FORM_INPUT]: env[POST_BODY],
        });
      }
      return (await rbProcCall(this._app, env)) as RackResponse;
    } catch (e) {
      if (!(e instanceof JSON.ParserError)) throw e;
      return this.badRequest("failed to parse body as JSON");
    }
  }

  badRequest(body = "Bad Request"): RackResponse {
    return [
      400,
      { "content-type": "text/plain", "content-length": String(rbStrBytesize(body)) },
      [body],
    ];
  }
}

Rack.PostBodyContentTypeParser = PostBodyContentTypeParser;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    PostBodyContentTypeParser?: typeof PostBodyContentTypeParser;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PostBodyContentTypeParser, null, "Rack::PostBodyContentTypeParser"]]);
