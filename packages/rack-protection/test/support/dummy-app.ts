import type { RackEnv, RackResponse } from "@blazetrails/rack";

export const DummyApp = {
  lastEnv: null as RackEnv | null,

  call(env: RackEnv): RackResponse {
    DummyApp.lastEnv = env;
    const body = env["REQUEST_METHOD"] === "HEAD" ? "" : "ok";
    return [200, { "content-type": (env["wants"] as string | undefined) ?? "text/plain" }, [body]];
  },
};
