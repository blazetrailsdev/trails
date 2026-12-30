import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { AuthenticityToken } from "@blazetrails/rack-protection";
import { Application, Trails } from "@blazetrails/trailties";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Builder } from "../lib/builder.js";
import { OmniAuth } from "../lib/omniauth.js";
import "./helper.js";

type Env = Record<string, unknown>;

const seen: { auth?: Record<string, unknown>; csrf?: string } = {};

class Recorder {
  constructor(readonly app: unknown) {}

  async call(env: Env): Promise<unknown> {
    const session = env["rack.session"] as Parameters<typeof AuthenticityToken.token>[0];
    if (env["PATH_INFO"] === "/token") {
      seen.csrf = await AuthenticityToken.token(session);
      return [200, {}, [seen.csrf]];
    }
    if (env["PATH_INFO"] === "/auth/developer/callback") {
      seen.auth = env["omniauth.auth"] as Record<string, unknown>;
      return [200, {}, ["signed in"]];
    }
    return await rbProcCall(this.app, env);
  }
}

describe("a trails app signs in through Developer", () => {
  let validationPhase: ReturnType<ReturnType<typeof OmniAuth.config>["requestValidationPhase"]>;

  beforeAll(async () => {
    validationPhase = OmniAuth.config().requestValidationPhase();
    OmniAuth.config().setRequestValidationPhase(OmniAuth.AuthenticityTokenProtection);
    OmniAuth.config().fullHost = "http://www.example.com";
    class OmniAuthApp extends Application {}
    Application.register(OmniAuthApp);
    Trails.application!.config.hosts.length = 0;
    Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
      builder.provider("developer");
    });
    Trails.application!.config.middleware.use(Recorder);
    await Trails.initializeBang();
  });

  afterAll(() => {
    OmniAuth.config().setRequestValidationPhase(validationPhase);
    OmniAuth.config().fullHost = null;
    Trails.application = null;
    Trails.appClass = null;
  });

  it("signs in from the form to the callback with the token check on", async ({ task }) => {
    const session = new IntegrationTest(task.name);
    await session.get("/token");
    await session.post("/auth/developer", { params: { authenticity_token: seen.csrf } });
    expect(session.response.status).toBe(200);
    expect(session.response.body).toContain("User Info");
    expect(session.response.body).toContain(
      "<form method='get' action='/auth/developer/callback' ",
    );
    expect(session.response.body).toContain("<input type='text' id='name' name='name'/>");
    expect(session.response.body).toContain("<input type='text' id='email' name='email'/>");
    await session.get("/auth/developer/callback", {
      params: { name: "Ada", email: "ada@example.com" },
    });
    expect(session.response.body).toBe("signed in");
    expect(seen.auth!["provider"]).toBe("developer");
    expect(seen.auth!["uid"]).toBe("ada@example.com");
    expect((seen.auth!["info"] as Record<string, unknown>)["name"]).toBe("Ada");
  });

  it("fails the request phase with authenticity-error without a token", async ({ task }) => {
    const session = new IntegrationTest(task.name);
    await session.get("/token");
    await session.post("/auth/developer");
    expect(session.response.status).toBe(302);
    expect(session.response.location).toMatch(
      /^\/auth\/failure\?message=authenticity-error&strategy=developer$/,
    );
  });
});
