import { IntegrationTest } from "@blazetrails/actionpack/testing";
import type { RackEnv } from "@blazetrails/rack";
import { AuthenticityToken, SessionHijacking } from "@blazetrails/rack-protection";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Application } from "../lib/application.js";
import { Trails } from "../lib/trails.js";

const seen: { csrf?: unknown; masked?: string; perForm?: string; foo?: unknown } = {};

class Recorder {
  constructor(readonly app: unknown) {}

  async call(env: RackEnv): Promise<unknown> {
    const session = env["rack.session"] as Extract<
      Parameters<typeof AuthenticityToken.token>[0],
      { clear(): unknown }
    >;
    seen.csrf = await session.get("csrf");
    seen.masked = await AuthenticityToken.token(session);
    seen.perForm = await AuthenticityToken.token(session, { path: "/ping" });
    seen.foo = await session.get("foo");
    if (env["HTTP_X_FOO"] != null) await session.set("foo", env["HTTP_X_FOO"]);
    return await rbProcCall(this.app, env);
  }
}

describe("a booted app mounts Rack::Protection over its session store", () => {
  beforeAll(async () => {
    await import("./fixtures/boot-app/config/application.js");
    Trails.application!.config.setRoot(new URL("./fixtures/boot-app", import.meta.url).pathname);
    Trails.application!.config.middleware.use(SessionHijacking, { logging: false });
    Trails.application!.config.middleware.use(AuthenticityToken, { logging: false });
    Trails.application!.config.middleware.use(Recorder);
    await Trails.initialize();
  });

  beforeEach(() => {
    for (const key of Object.keys(seen)) delete seen[key as keyof typeof seen];
  });

  afterAll(() => {
    Trails.application = null;
    Application.appClass = null;
  });

  it("accepts a POST carrying the stored token", async ({ task }) => {
    const session = new IntegrationTest(task.name);
    await session.get("/ping");
    expect(session.response.status).toBe(200);
    const { csrf, masked, perForm } = seen;
    expect(csrf).toEqual(expect.any(String));

    for (const token of [csrf as string, masked!, perForm!]) {
      await session.post("/ping", { headers: { "X-CSRF-Token": token } });
      expect(session.response.status).toBe(200);
      expect(seen.csrf).toBe(csrf);
    }
    await session.post("/ping", { params: { authenticity_token: masked } });
    expect(session.response.status).toBe(200);
  });

  it("denies a POST without the stored token", async ({ task }) => {
    const session = new IntegrationTest(task.name);
    await session.get("/ping");
    await session.post("/ping");
    expect(session.response.status).toBe(403);
    await session.post("/ping", {
      headers: { "X-CSRF-Token": AuthenticityToken.randomToken() },
    });
    expect(session.response.status).toBe(403);
  });

  it("drops the session when the tracked User-Agent changes", async ({ task }) => {
    const session = new IntegrationTest(task.name);
    await session.get("/ping", { headers: { "User-Agent": "a", "X-Foo": "bar" } });
    await session.get("/ping", { headers: { "User-Agent": "a" } });
    expect(seen.foo).toBe("bar");
    const { csrf } = seen;

    await session.get("/ping", { headers: { "User-Agent": "b" } });
    expect(seen.foo).toBeUndefined();
    expect(seen.csrf).not.toBe(csrf);
  });
});
