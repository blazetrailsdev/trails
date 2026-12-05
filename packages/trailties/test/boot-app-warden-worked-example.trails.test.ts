import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import {
  Helpers,
  Manager,
  Strategies,
  Warden,
  type Config,
  type Proxy,
  type StrategiesBase,
} from "@blazetrails/warden";
import { block } from "@blazetrails/ruby-compat/hash";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { Application } from "../lib/application.js";
import { Trails } from "../lib/trails.js";

type User = { id: number; name: string };
const USERS: Record<string, User> = { 1: { id: 1, name: "fred" } };

/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type */
interface WardenIntegrationTest extends Included<typeof Helpers> {}
class WardenIntegrationTest extends IntegrationTest {}
/* eslint-enable @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type */
include(WardenIntegrationTest, Helpers);

describe("warden worked example: password strategy, protected controller, failure app, login_as", () => {
  const loggedOut: unknown[] = [];

  beforeAll(async () => {
    Strategies.add("password", null, function () {
      rbModDefineMethod(this, "isValid", function (this: StrategiesBase) {
        return this.params()["username"] != null || this.params()["password"] != null;
      });
      rbModDefineMethod(this, "authenticateBang", async function (this: StrategiesBase) {
        const user = await Promise.resolve(
          Object.values(USERS).find((u) => u.name === this.params()["username"]),
        );
        if (user && this.params()["password"] === "sekrit") this.successBang(user);
        else this.failBang("Could not log in");
      });
    });
    Manager.serializeIntoSession((user: User) => user.id);
    Manager.serializeFromSession((id: number) => USERS[id] ?? null);
    Manager.beforeLogout((_user: unknown, _auth: Proxy, opts: Record<string, unknown>) => {
      loggedOut.push(opts.scope);
    });

    await import("./fixtures/boot-app/config/application.js");
    Trails.application!.config.setRoot(new URL("./fixtures/boot-app", import.meta.url).pathname);
    const { SessionsController } =
      await import("./fixtures/boot-app/app/controllers/sessions-controller.js");
    Trails.application!.config.middleware.use(
      Manager,
      {},
      block((manager: Config) => {
        manager.defaultStrategies("password");
        manager.failureApp = SessionsController.action("new");
      }),
    );
    await Trails.initialize();
  }, 15_000);

  afterEach(() => {
    Warden.testResetBang!();
  });

  afterAll(() => {
    Strategies.clearBang();
    Trails.application = null;
    Application.appClass = null;
  });

  it("sends an unauthenticated request to the failure app with the attempted path", async ({
    task,
  }) => {
    const session = new WardenIntegrationTest(task.name);
    await session.get("/dashboard");
    expect(session.response.status).toBe(401);
    expect(JSON.parse(session.response.body)).toEqual({
      attemptedPath: "/dashboard",
      pathInfo: "/unauthenticated",
    });
  });

  it("authenticates through the password strategy and serves the next request from the session", async ({
    task,
  }) => {
    const session = new WardenIntegrationTest(task.name);
    await session.post("/session", { params: { username: "fred", password: "sekrit" } });
    expect(session.response.status).toBe(201);
    await session.get("/dashboard");
    expect(session.response.status).toBe(200);
    expect(JSON.parse(session.response.body)).toEqual({ user: USERS[1] });
  });

  it("logs a user in with login_as", async ({ task }) => {
    const session = new WardenIntegrationTest(task.name);
    session.loginAs(USERS[1]);
    await session.get("/dashboard");
    expect(session.response.status).toBe(200);
  });

  it("clears the scope on logout and runs before_logout", async ({ task }) => {
    const session = new WardenIntegrationTest(task.name);
    session.loginAs(USERS[1]);
    await session.get("/dashboard");
    expect(session.response.status).toBe(200);

    session.logout("default");
    await session.get("/dashboard");
    expect(session.response.status).toBe(401);
    expect(loggedOut).toContain("default");
  });
});
