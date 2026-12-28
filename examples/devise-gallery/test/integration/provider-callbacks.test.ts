import { OmniAuth } from "@blazetrails/omniauth";
import { setLoadImporter } from "@blazetrails/ruby-compat/load";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Plugin } from "../../app/models/plugin.ts";

setEnv("TRAILS_ENV", env.TRAILS_ENV ?? "test");
setLoadImporter((url) => import(url));
await import("../../config/application.ts");
const { Devise } = await import("@blazetrails/devise");
for (const { setup } of Plugin.all()) {
  if (setup != null) await import(`../../providers/${setup}.ts`);
}
/** Without `developer`, which the app's own initializer adds later. */
const PROVIDERS = Object.keys(Devise.omniauthConfigs);

const { ApplicationIntegrationTest } = await import("../test-helper.ts");
const { OmniauthCallbacksController } =
  await import("../../app/controllers/users/omniauth-callbacks-controller.ts");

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
