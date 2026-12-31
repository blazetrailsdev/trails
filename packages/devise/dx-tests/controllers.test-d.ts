import { ActionController } from "@blazetrails/actionpack";
import type {} from "@blazetrails/devise";
import { describe, expectTypeOf, it } from "vitest";

class OmniauthCallbacksController extends ActionController.Base {
  async developer(user: { email: string }): Promise<void> {
    await this.signInAndRedirect(user, { event: "authentication" });
    await this.signInAndRedirect("user", user);
    await this.signOutAndRedirect("user");
    // @ts-expect-error it needs a resource or a scope
    await this.signInAndRedirect();
  }
}

describe("Devise::Controllers::Helpers", () => {
  it("types the redirecting helpers of every controller", () => {
    expectTypeOf<OmniauthCallbacksController["signInAndRedirect"]>().returns.toEqualTypeOf<
      Promise<unknown>
    >();
    expectTypeOf<OmniauthCallbacksController["signOutAndRedirect"]>().returns.toEqualTypeOf<
      Promise<unknown>
    >();
  });
});
