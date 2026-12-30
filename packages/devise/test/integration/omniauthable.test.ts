import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { ActiveSupportJSON } from "@blazetrails/activesupport";
import {
  assertDifference,
  assertNoDifference,
  assertRaises,
} from "@blazetrails/activesupport/testing/assertions";
import { OmniAuth } from "@blazetrails/omniauth";
import { block } from "@blazetrails/ruby-compat";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import "../test-helper.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { teardown } from "../support/helpers.js";
import { IntegrationTest } from "../support/http-method-compatibility.js";
import type { RouteHelpers } from "../support/integration.js";
import "../support/integration.js";
import { User } from "../trails-app/app/active-record/user.js";
import { OmniauthCallbacksController } from "../trails-app/app/controllers/users/omniauth-callbacks-controller.js";

useDeviseSchema();

let t: IntegrationTest & RouteHelpers;

const warden = () => t.warden() as WardenProxy;
const text = () => t.doc.documentElement.textContent.replace(/\s+/g, " ");
const userCount = () => User.count();

beforeEach(async ({ task }) => {
  t = new IntegrationTest(task.name) as IntegrationTest & RouteHelpers;
  await t.beforeSetup();
});

afterEach(async () => {
  await teardown(t);
});

describe("OmniauthableIntegrationTest", () => {
  const FACEBOOK_INFO = {
    id: "12345",
    link: "http://facebook.com/josevalim",
    email: "user@example.com",
    first_name: "Jose",
    last_name: "Valim",
    website: "http://blog.plataformatec.com.br",
  };

  const mockAuth = () => OmniAuth.config().mockAuth as Record<string, unknown>;

  beforeEach(() => {
    OmniAuth.config().testMode = true;
    mockAuth()["facebook"] = {
      uid: "12345",
      provider: "facebook",
      user_info: { nickname: "josevalim" },
      credentials: { token: "plataformatec" },
      extra: { user_hash: FACEBOOK_INFO },
    };
    OmniAuth.config().addCamelization("facebook", "FaceBook");
    if (rbObjRespondTo(OmniAuth.config(), "requestValidationPhase")) {
      OmniAuth.config().setRequestValidationPhase((_env: unknown) => {});
    }
  });

  afterEach(() => {
    delete OmniAuth.config().camelizations["facebook"];
    OmniAuth.config().testMode = false;
  });

  async function stubActionBang(name: "signInFacebook", blk: () => Promise<void>): Promise<void> {
    const { prototype } = OmniauthCallbacksController;
    const oldFacebook = prototype.facebook;
    try {
      prototype.facebook = prototype[name];
      await blk();
    } finally {
      prototype.facebook = oldFacebook;
    }
  }

  async function visit(url: string): Promise<void> {
    await t.get(url, { headers: t.requestHeaders() });
    await t.followRedirects(url);
  }

  it("omniauth sign in should not run model validations", async () => {
    await stubActionBang("signInFacebook", async () => {
      await t.createUser();
      await t.post("/users/auth/facebook");
      await t.followRedirectBang();
      expect(await warden().isAuthenticated("user")).toBeTruthy();

      expect(User.validationsPerformed).toBeFalsy();
    });
  });

  it("can access omniauth.auth in the env hash", async () => {
    await t.post("/users/auth/facebook");
    await t.followRedirectBang();

    const json = ActiveSupportJSON.decode(t.response.body) as Record<
      string,
      Record<string, unknown>
    >;

    expect(json["uid"]).toEqual("12345");
    expect(json["provider"]).toEqual("facebook");
    expect(json["user_info"]["nickname"]).toEqual("josevalim");
    expect(json["extra"]["user_hash"]).toEqual(FACEBOOK_INFO);
    expect(json["credentials"]["token"]).toEqual("plataformatec");
  });

  it("cleans up session on sign up", async () => {
    await assertNoDifference(userCount, async () => {
      await t.post("/users/auth/facebook");
      await t.followRedirectBang();
    });

    expect(await t.session().get("devise.facebook_data")).toBeTruthy();

    await assertDifference(userCount, async () => {
      await visit("/users/sign-up");
      t.findField("Password").value = "12345678";
      t.findField("Password confirmation").value = "12345678";
      await t.submitForm(t.findButton("Sign up"));
    });

    t.assertCurrentUrl("/");
    expect(text()).toContain("You have signed up successfully.");
    expect(text()).toContain("Hello User user@example.com");
    expect(await t.session().get("devise.facebook_data")).toBeFalsy();
  });

  it("cleans up session on cancel", async () => {
    await assertNoDifference(userCount, async () => {
      await t.post("/users/auth/facebook");
      await t.followRedirectBang();
    });

    expect(await t.session().get("devise.facebook_data")).toBeTruthy();
    await visit("/users/cancel");
    expect(await t.session().get("devise.facebook_data")).toBeFalsy();
  });

  it("cleans up session on sign in", async () => {
    await assertNoDifference(userCount, async () => {
      await t.post("/users/auth/facebook");
      await t.followRedirectBang();
    });

    expect(await t.session().get("devise.facebook_data")).toBeTruthy();
    await t.signInAsUser();
    expect(await t.session().get("devise.facebook_data")).toBeFalsy();
  });

  it("sign in and send remember token if configured", async () => {
    await t.post("/users/auth/facebook");
    await t.followRedirectBang();
    expect((await warden().cookies()).get("remember_user_token")).toBeNil();

    await stubActionBang("signInFacebook", async () => {
      await t.createUser();
      await t.post("/users/auth/facebook");
      await t.followRedirectBang();
      expect(await warden().isAuthenticated("user")).toBeTruthy();
      expect((await warden().cookies()).get("remember_user_token")).toBeTruthy();
    });
  });

  it("authorization path via GET when Omniauth allowed_request_methods includes GET", async () => {
    const originalAllowed = OmniAuth.config().allowedRequestMethods;
    try {
      OmniAuth.config().allowedRequestMethods = ["get", "post"];

      await t.get("/users/auth/facebook");

      t.assertResponse(":redirect");
    } finally {
      OmniAuth.config().allowedRequestMethods = originalAllowed;
    }
  });

  it("authorization path via GET when Omniauth allowed_request_methods doesn't include GET", async () => {
    const originalAllowed = OmniAuth.config().allowedRequestMethods;
    try {
      OmniAuth.config().allowedRequestMethods = ["post"];

      await assertRaises([ActionController.RoutingError], {}, async () => {
        await t.get("/users/auth/facebook");
      });
    } finally {
      OmniAuth.config().allowedRequestMethods = originalAllowed;
    }
  });

  it("generates a link to authenticate with provider", async () => {
    await visit("/users/sign-in");
    t.assertSelect(
      "form[action=?][method=post]",
      "/users/auth/facebook",
      block(() => {
        t.assertSelect("input[type=submit][value=?]", "Sign in with FaceBook");
      }),
    );
  });

  it("generates a proper link when SCRIPT_NAME is set", async () => {
    t.customHeaders = { SCRIPT_NAME: "/q" };
    await visit("/users/sign-in");
    t.assertSelect(
      "form[action=?][method=post]",
      "/q/users/auth/facebook",
      block(() => {
        t.assertSelect("input[type=submit][value=?]", "Sign in with FaceBook");
      }),
    );
  });

  it("handles callback error parameter according to the specification", async () => {
    mockAuth()["facebook"] = "access_denied";
    await visit("/users/auth/facebook/callback?error=access_denied");
    t.assertCurrentUrl("/users/sign-in");
    expect(text()).toContain('Could not authenticate you from FaceBook because "Access denied".');
  });

  it("handles other exceptions from OmniAuth", async () => {
    mockAuth()["facebook"] = "invalid_credentials";

    await t.post("/users/auth/facebook");
    await t.followRedirectBang();
    await t.followRedirectBang();

    expect(text()).toContain(
      'Could not authenticate you from FaceBook because "Invalid credentials".',
    );
  });
});
