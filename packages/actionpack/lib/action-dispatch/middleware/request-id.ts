import { hashAset } from "@blazetrails/ruby-compat/hash";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { Request } from "../http/request.js";
import { ActionDispatch } from "../../namespaces.js";

type RackApp = (env: RackEnv) => Promise<RackResponse>;

export interface RequestIdOptions {
  header?: string;
}

export class RequestId {
  private app: RackApp | { call: RackApp };
  private header: string;
  private envHeader: string;

  constructor(app: RackApp | { call: RackApp }, options: RequestIdOptions = {}) {
    this.app = app;
    this.header = options.header ?? "X-Request-Id";
    this.envHeader = `HTTP_${this.header.toUpperCase().replaceAll("-", "_")}`;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const req = new Request(env);
    req.requestId = this.makeRequestId(req.getHeader(this.envHeader) as string | undefined);
    const [status, headers, body] = await (rbProcCall(this.app, env) as Promise<RackResponse>);
    hashAset(headers, this.header.toLowerCase(), req.requestId);
    return [status, headers, body];
  }

  private makeRequestId(requestId: string | undefined): string {
    if (requestId != null && requestId !== "") {
      return requestId.replace(/[^\w\-@]/g, "").slice(0, 255);
    }
    return this.internalRequestId();
  }

  /** @internal */
  private internalRequestId(): string {
    return SecureRandom.uuid();
  }
}

ActionDispatch.RequestId = RequestId;
