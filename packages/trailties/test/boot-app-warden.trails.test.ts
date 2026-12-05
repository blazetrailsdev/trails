import { block } from "@blazetrails/ruby-compat/hash";
import { Config, Manager } from "@blazetrails/warden";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Application } from "../lib/application.js";
import { Trails } from "../lib/trails.js";

describe("a booted app mounts Warden::Manager through config.middleware.use", () => {
  let yielded: unknown = null;

  beforeAll(async () => {
    await import("./fixtures/boot-app/config/application.js");
    Trails.application!.config.setRoot(new URL("./fixtures/boot-app", import.meta.url).pathname);
    Trails.application!.config.middleware.use(
      Manager,
      {},
      block((manager: Config) => {
        yielded = manager;
      }),
    );
    await Trails.initialize();
  }, 15_000);

  afterAll(() => {
    Trails.application = null;
    Application.appClass = null;
  });

  it("yields the manager's Warden::Config to the use block", async () => {
    await Trails.application!.call({ REQUEST_METHOD: "GET", PATH_INFO: "/ping" });
    expect(yielded).toBeInstanceOf(Config);
  });

  it("hands a controller request.env['warden'] as a Warden::Proxy over the request's rack.session", async () => {
    const [status, , body] = await Trails.application!.call({
      REQUEST_METHOD: "GET",
      PATH_INFO: "/warden",
    });
    expect(status).toBe(200);
    const chunks: string[] = [];
    for await (const chunk of body as AsyncIterable<string>) chunks.push(chunk);
    expect(JSON.parse(chunks.join(""))).toMatchObject({ proxy: true, session: true });
  });

  it("answers an anonymous request as unauthenticated, and warden.session raises Warden::NotAuthenticated", async () => {
    const [, , body] = await Trails.application!.call({
      REQUEST_METHOD: "GET",
      PATH_INFO: "/warden",
    });
    const chunks: string[] = [];
    for await (const chunk of body as AsyncIterable<string>) chunks.push(chunk);
    expect(JSON.parse(chunks.join(""))).toMatchObject({
      authenticated: false,
      notAuthenticated: true,
    });
  });
});
