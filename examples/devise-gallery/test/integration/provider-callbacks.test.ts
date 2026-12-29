import { ActionController } from "@blazetrails/actionpack";
import { constantize } from "@blazetrails/activesupport";
import { OmniAuth } from "@blazetrails/omniauth";
import { constSet } from "@blazetrails/ruby-compat/include";
import { setLoadImporter } from "@blazetrails/ruby-compat/load";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Plugin } from "../../app/models/plugin.ts";

setEnv("TRAILS_ENV", env.TRAILS_ENV ?? "test");
setLoadImporter((url) => import(url));
await import("../../config/application.ts");
const { Devise } = await import("@blazetrails/devise");
for (const { setup } of Plugin.all()) {
  if (setup != null) await import(`../../providers/${setup}.ts`);
}
const PROVIDERS = Object.keys(Devise.omniauthConfigs);

const { ApplicationIntegrationTest } = await import("../test-helper.ts");
const { OmniauthCallbacksController } =
  await import("../../app/controllers/users/omniauth-callbacks-controller.ts");
const { OmniauthCallbacksController: SamlCallbacksController } =
  await import("../../providers/saml-callbacks-controller.ts");
const { SessionsController: SamlSessionsController } =
  await import("../../providers/saml-sessions-controller.ts");
const { SessionsController } =
  await import("@blazetrails/devise/app/controllers/devise/sessions-controller.js");
const { User } = await import("../../app/models/user.ts");
const { pageOf } = await import("../test-helpers/page-helper.ts");

type Auth = { provider: string; uid: string };

describe("ProviderCallbacksTest", () => {
  const callback = async (provider: string) => {
    const t = new ApplicationIntegrationTest("provider-callbacks");
    await t.get(`/users/auth/${provider}/callback`);
    return t.response;
  };

  beforeAll(() => {
    OmniAuth.config().testMode = true;
  });

  afterAll(() => {
    OmniAuth.config().testMode = false;
  });

  it("has a provider for each setup page", () => {
    const setups = Plugin.all().filter(({ setup }) => setup != null);
    expect(PROVIDERS.length).toBe(setups.length);
  });

  it.each(PROVIDERS)("calls the method with exactly the provider's name, %s", async (provider) => {
    OmniAuth.config().addMock(provider, { uid: "1234" });
    expect((await callback(provider)).status).toBe(404);

    Object.defineProperty(OmniauthCallbacksController.prototype, provider, {
      configurable: true,
      async value(this: InstanceType<typeof OmniauthCallbacksController>) {
        const auth = this.request.env["omniauth.auth"] as Auth;
        await this.render({ plain: `${auth.provider} ${auth.uid}` });
      },
    });
    OmniauthCallbacksController.clearActionMethodsBang();
    const response = await callback(provider);
    expect(response.status).toBe(200);
    expect(response.body).toBe(`${provider} 1234`);
  });
});

describe("SamlCallbackTest", () => {
  const CALLBACK = "/users/auth/saml/callback";
  let t: InstanceType<typeof ApplicationIntegrationTest>;

  const useController = (controller: unknown) =>
    constSet(constantize("Users") as { name: string }, "OmniauthCallbacksController", controller);

  const flash = (key: string) => pageOf(t).flash(key);

  const saml = Devise.omniauthConfigs.saml as { options: { idpSloServiceUrl?: string } };

  class WithSamlSession extends SamlCallbacksController {
    override async saml(): Promise<void> {
      await this.session.set("saml_uid", "1234");
      await this.session.set("saml_session_index", "5678");
      await super.saml();
    }
  }

  const answer = async (uid: string | null, email: string | null) => {
    OmniAuth.config().addMock("saml", { uid, info: { email } });
    t = new ApplicationIntegrationTest("saml-callback");
    await t.post(CALLBACK);
  };

  beforeEach(async () => {
    await User.deleteAll();
    OmniAuth.config().testMode = true;
    ActionController.Base.allowForgeryProtection = true;
    useController(SamlCallbacksController);
  });

  afterEach(() => {
    OmniAuth.config().testMode = false;
    ActionController.Base.allowForgeryProtection = false;
    useController(OmniauthCallbacksController);
    constSet(Devise, "SessionsController", SessionsController);
    Devise.signOutAllScopes = false;
    delete saml.options.idpSloServiceUrl;
  });

  it("signs in from a post without a token, and finds the account by its uid", async () => {
    for (const email of ["ada@example.com", "ada.lovelace@example.com"]) {
      await answer("1234", email);
      expect(await flash("notice")).toBe("Successfully authenticated from SAML account.");
      await t.followRedirectBang();
      expect(pageOf(t).accounts()).toEqual(["user: ada@example.com"]);
    }
    expect(await User.count()).toBe(1);
  });

  it("refuses the post when forgery protection covers the action", async () => {
    class Protected extends SamlCallbacksController {
      static {
        this.protectFromForgery({ with: "exception" });
      }
    }
    useController(Protected);
    await answer("1234", "ada@example.com");
    expect(t.response.status).toBe(422);
    expect(await User.count()).toBe(0);
  });

  it("refuses an answer with no ID, no email, or the email of another account", async () => {
    await User.fromOmniauth("developer", "ada", "ada@example.com").saveBang();
    for (const [uid, email, reason] of [
      [null, "grace@example.com", "your provider sent no ID"],
      ["1234", null, "Email can't be blank"],
      ["1234", "ada@example.com", "Email has already been taken"],
    ]) {
      await answer(uid, email);
      expect(await flash("alert")).toContain(reason);
    }
    expect(await User.count()).toBe(1);
  });

  it.each([true, false])(
    "sends a SAML sign-out on to the provider, with signOutAllScopes %s",
    async (signOutAllScopes) => {
      Devise.signOutAllScopes = signOutAllScopes;
      constSet(Devise, "SessionsController", SamlSessionsController);
      saml.options.idpSloServiceUrl = "https://idp.example.com/slo";
      useController(WithSamlSession);
      await answer("1234", "ada@example.com");
      ActionController.Base.allowForgeryProtection = false;
      await t.delete("/users/sign-out");
      expect(t.response.location).toBe("http://www.example.com/users/auth/saml/spslo");
      const session = await t.session();
      expect(await session.get("saml_uid")).toBe("1234");
      expect(await session.get("saml_session_index")).toBe("5678");
      expect(await session.get("warden.user.user.key")).toBeUndefined();
    },
  );

  it.each([
    ["the provider has no logout URL", WithSamlSession, undefined],
    ["the account did not use SAML", SamlCallbacksController, "https://idp.example.com/slo"],
  ])("signs out here alone when %s", async (_reason, controller, idpSloServiceUrl) => {
    constSet(Devise, "SessionsController", SamlSessionsController);
    saml.options.idpSloServiceUrl = idpSloServiceUrl;
    useController(controller);
    await answer("1234", "ada@example.com");
    ActionController.Base.allowForgeryProtection = false;
    await t.delete("/users/sign-out");
    expect(t.response.location).toBe("http://www.example.com/");
  });

  it("shows a rejected answer's reason, without a token", async () => {
    OmniAuth.config().testMode = false;
    t = new ApplicationIntegrationTest("saml-callback");
    await t.post(CALLBACK);
    expect(await flash("alert")).toMatch(
      /^Could not authenticate you from SAML because "Invalid.ticket"\.$/,
    );
  });

  it("serves the metadata to give the provider", async () => {
    OmniAuth.config().testMode = false;
    t = new ApplicationIntegrationTest("saml-callback");
    await t.get("/users/auth/saml/metadata");
    expect(t.response.status).toBe(200);
    expect(t.response.body).toContain(
      'entityID="https://your-app.example/users/auth/saml/metadata"',
    );
    expect(t.response.body).toContain(
      'Location="https://your-app.example/users/auth/saml/callback"',
    );
  });
});
