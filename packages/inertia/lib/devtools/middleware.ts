import type { RackApp, RackEnv, RackResponse } from "@blazetrails/rack";
import { File } from "@blazetrails/ruby-compat/file";
import { rbProcCall, rtest } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import { InertiaRails } from "../namespaces.js";
import { Recorder } from "./recorder.js";

export class Middleware {
  static readonly RECORDED_DESTINATIONS: readonly string[] = Object.freeze([
    "document",
    "empty",
    "frame",
    "iframe",
  ]);

  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    if (!rtest(InertiaRails.Devtools!.isEnabled()))
      return rbProcCall(this._app, env) as Promise<RackResponse>;
    if (this.isReadApi(env)) {
      return (await Trails.logger!.silence(
        undefined,
        () => rbProcCall(this._app, env) as Promise<RackResponse>,
      ))!;
    }
    if (this.isSubresource(env) || this.isSkipped(env["PATH_INFO"] as string)) {
      return rbProcCall(this._app, env) as Promise<RackResponse>;
    }

    return new Recorder(env).record(
      async () => rbProcCall(this._app, env) as Promise<RackResponse>,
    );
  }

  /** @internal */
  private isReadApi(env: RackEnv): boolean {
    return (env["PATH_INFO"] as string).startsWith(`${InertiaRails.Devtools!.ROUTE_PREFIX}/`);
  }

  /** @internal */
  private isSubresource(env: RackEnv): boolean {
    const destination = env["HTTP_SEC_FETCH_DEST"] as string | undefined;
    return destination != null && !Middleware.RECORDED_DESTINATIONS.includes(destination);
  }

  /** @internal */
  private isSkipped(path: string): boolean {
    const relativePath = path.replace(/^\//, "");

    return [InertiaRails.Devtools!.config().except ?? []]
      .flat()
      .some((pattern) =>
        pattern instanceof RegExp
          ? pattern.test(path)
          : File.fnmatch(String(pattern), relativePath),
      );
  }
}
