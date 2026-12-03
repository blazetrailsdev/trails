import { ActiveStorage } from "@blazetrails/activestorage";
import type { RackApp, RackEnv, RackResponse } from "@blazetrails/rack";
import { constSet, rbProcCall, TopLevel } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";

export class UploadedScriptGuard {
  static readonly SERVABLE =
    /^(image|video|audio)\/|^(application\/pdf|application\/octet-stream|text\/plain|multipart\/byteranges)$/;

  private app: RackApp;

  constructor(app: RackApp) {
    this.app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const [status, headers, body] = (await rbProcCall(this.app, env)) as RackResponse;

    const type = headers["content-type"] as string | undefined;
    if (
      ["GET", "HEAD"].includes(env["REQUEST_METHOD"] as string) &&
      (env["PATH_INFO"] as string).startsWith(`${ActiveStorage.routesPrefix}/`) &&
      type != null
    ) {
      if (!UploadedScriptGuard.SERVABLE.test(type.split(";")[0].trim().toLowerCase())) {
        headers["content-type"] = ActiveStorage.binaryContentType;
      }
    }

    return [status, headers, body];
  }
}

constSet(TopLevel, "UploadedScriptGuard", UploadedScriptGuard);

Trails.application.config.middleware.use(UploadedScriptGuard);
