import { Request, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { rbProcCall, rtest } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { OpenID, type Response } from "../openid.js";

export class SimpleAuth {
  readonly app: RackApp;
  readonly identifier: string;

  constructor(app: RackApp, identifier: string) {
    this.app = app;
    this.identifier = identifier;
    return new OpenID(this as unknown as RackApp) as never;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    if (await this.isSessionAuthenticated(env)) {
      return (await rbProcCall(this.app, env)) as RackResponse;
    } else if (this.isSuccessfulResponse(env)) {
      await this.authenticateSession(env);
      return this.redirectTo(this.requestedUrl(env));
    } else {
      return this.authenticationRequest();
    }
  }

  /** @internal */
  private session(env: RackEnv): object {
    const session = env["rack.session"];
    return rtest(session) ? (session as object) : this.raiseSessionError();
  }

  /** @internal */
  private raiseSessionError(): never {
    throw new RuntimeError("Rack::OpenID::SimpleAuth requires a session");
  }

  /** @internal */
  private async isSessionAuthenticated(env: RackEnv): Promise<boolean> {
    return (await hashAref(this.session(env), "authenticated")) === true;
  }

  /** @internal */
  private async authenticateSession(env: RackEnv): Promise<void> {
    await hashAset(this.session(env), "authenticated", true);
  }

  /** @internal */
  private isSuccessfulResponse(env: RackEnv): boolean | null {
    const resp = env[OpenID.RESPONSE] as Response | null | undefined;
    if (resp != null) {
      return resp.status === "success" && resp.displayIdentifier === this.identifier;
    }
    return null;
  }

  /** @internal */
  private requestedUrl(env: RackEnv): string {
    const req = new Request(env);
    return req.url;
  }

  /** @internal */
  private redirectTo(url: string): RackResponse {
    return [303, { "Content-Type": "text/html", Location: url }, []];
  }

  /** @internal */
  private authenticationRequest(): RackResponse {
    return [401, { [OpenID.AUTHENTICATE_HEADER]: this.wwwAuthenticateHeader() }, []];
  }

  /** @internal */
  private wwwAuthenticateHeader(): string {
    return OpenID.buildHeader({ identifier: this.identifier });
  }
}

OpenID.SimpleAuth = SimpleAuth;
