import {
  Request,
  type RackBody,
  type RackEnv,
  type RackHeaders,
  type RackResponse,
} from "@blazetrails/rack";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import {
  rbModName,
  rbObjRespondTo,
  rbProcCall,
  rbObjAsString,
} from "@blazetrails/ruby-compat/object";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";

import { Base } from "./base.js";

export class JsonCsrf extends Base {
  static {
    this.defaultOptions({ allowIf: null });
  }

  declare react: (env: RackEnv) => Promise<RackResponse | null>;

  override async call(env: RackEnv): Promise<RackResponse> {
    const request = new Request(env);
    const [status, headers, body] = (await rbProcCall(this.app, env)) as RackResponse;

    if (await this.hasVector(request, headers)) {
      this.warn(env, `attack prevented by ${rbModName(this.constructor)}`);

      return (await this.reactAndClose(env, body)) ?? [status, headers, body];
    } else {
      return [status, headers, body];
    }
  }

  async hasVector(request: Request, headers: RackHeaders): Promise<boolean> {
    if (request.isXhr()) return false;
    if (this.options.allowIf != null) {
      const allowed = await rbProcCall(this.options.allowIf, request.env);
      if (allowed != null && allowed !== false) return false;
    }
    const contentType = stringSplit(rbObjAsString(hashAref(headers, "content-type")), ";", 2)[0];
    if (contentType == null || !/^\s*application\/json\s*$/m.test(contentType)) return false;

    return this.origin(request.env) == null && this.referrer(request.env) !== request.host;
  }

  async reactAndClose(env: RackEnv, body: RackBody): Promise<RackResponse | null> {
    const reaction = await this.react(env);

    if (reaction != null) await this.closeBody(body);

    return reaction;
  }

  closeBody(body: RackBody): unknown {
    if (rbObjRespondTo(body, "close")) return (body as unknown as { close(): unknown }).close();
    return null;
  }
}

JsonCsrf.prototype.react = JsonCsrf.prototype.deny as never;
