import { afterEach, describe, expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { getOsAsync } from "@blazetrails/ruby-compat/os-adapter";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Application } from "@blazetrails/trailties";
import { DevServer } from "../lib/dev-server.js";
import { Trails, _resetTrailsEnv } from "@blazetrails/trailties/trails";

describe("the development server", () => {
  let savedEnv: string | undefined;
  let savedUrl: string | undefined;
  let server: DevServer | undefined;

  afterEach(async () => {
    await server?.stop();
    await Base.connectionHandler.clearAllConnectionsBang("all");
    setEnv("TRAILS_ENV", savedEnv);
    setEnv("DATABASE_URL", savedUrl);
    _resetTrailsEnv();
    Trails.application = null;
    Application.appClass = null;
  });

  it("answers a request with the config.x value the application class set at boot", async () => {
    const dir = await getFs().mkdtemp!(`${(await getOsAsync()).tmpdir()}${getPath().sep}boot-app-`);
    savedEnv = env.TRAILS_ENV;
    savedUrl = env.DATABASE_URL;
    setEnv("TRAILS_ENV", "development");
    setEnv("DATABASE_URL", `sqlite3:${dir}/development.sqlite3`);
    _resetTrailsEnv();

    const app = new URL("../../trailties/test/fixtures/boot-app/", import.meta.url);
    await import(new URL("config/application.ts", app).href);
    const root = app.pathname.slice(0, -1);
    Trails.application!.config.setRoot(root);
    await Trails.initialize();

    server = new DevServer({ port: 0, host: "127.0.0.1", cwd: root, app: Trails.application! });
    await server.start();
    const { httpServer } = (
      server as unknown as { server: { httpServer: { address(): { port: number } } } }
    ).server;
    const address = httpServer.address();

    const response = await fetch(`http://127.0.0.1:${address.port}/setting`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("set at boot");

    await Trails.application!.reloader.reloadBang();
    const reloaded = await fetch(`http://127.0.0.1:${address.port}/setting`);
    expect(await reloaded.text()).toBe("set at boot");
  }, 30_000);
});
