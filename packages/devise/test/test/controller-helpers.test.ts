import { beforeEach, describe, expect, it } from "vitest";
import { ControllerTestRequest as TestRequest, TestCase } from "@blazetrails/actionpack/testing";
import { days } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat/include";
import { rbObjIvarSet } from "@blazetrails/ruby-compat/object";
import { Manager, type Proxy as WardenProxy } from "@blazetrails/warden";
import { Trails } from "@blazetrails/trailties";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { Test } from "../trails-app/config/boot.js";
import { assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";
import { FailureApp } from "../../lib/failure-app.js";
import { ControllerHelpers } from "../../lib/test/controller-helpers.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { createUser, swap } from "../support/helpers.js";
import { StreamingController } from "../trails-app/app/controllers/streaming-controller.js";
import { UsersController } from "../trails-app/app/controllers/users-controller.js";

type Helpers = {
  signIn(resource: unknown, opts?: { scope?: string | null }): Promise<void>;
  signOut(resourceOrScope: unknown): Promise<void>;
  warden(): WardenProxy;
};

const newUserSessionPath = "/users/sign-in";

const REDIRECT_BODY =
  '<html><body>You are being <a href="http://test.host/users/sign_in">redirected</a>.</body></html>';

describe("TestControllerHelpersTest", () => {
  useDeviseSchema();

  class TestControllerHelpersTest extends TestCase {
    static {
      this.tests(UsersController);
      include(this, ControllerHelpers);
    }
  }

  let tc: TestControllerHelpersTest & Helpers;

  beforeEach(async ({ task }) => {
    tc = new TestControllerHelpersTest(task.name) as TestControllerHelpersTest & Helpers;
    await tc.beforeSetup();
    tc.routes = Trails.application!.routes();
  });

  it("redirects if attempting to access a page unauthenticated", async () => {
    await tc.get("index");
    tc.assertRedirectedTo(newUserSessionPath);
    expect((await tc.flash()).get("alert")).toEqual(
      "You need to sign in or sign up before continuing.",
    );
  });

  it("redirects if attempting to access a page with an unconfirmed account", async () => {
    await swap(Devise, { allowUnconfirmedAccessFor: days(0) }, async () => {
      const user = await createUser();
      expect(user.isActiveForAuthentication()).toBeFalsy();

      await tc.signIn(user);
      await tc.get("index");
      tc.assertRedirectedTo(newUserSessionPath);
    });
  });

  it("returns nil if accessing current_user with an unconfirmed account", async () => {
    await swap(Devise, { allowUnconfirmedAccessFor: days(0) }, async () => {
      const user = await createUser();
      expect(user.isActiveForAuthentication()).toBeFalsy();

      await tc.signIn(user);
      await tc.get("accept", { params: { id: user } });
      expect((tc.controller as unknown as { _currentUser: unknown })._currentUser).toBeNil();
    });
  });

  it("does not redirect with valid user", async () => {
    const user = await createUser();
    await user.confirm();

    await tc.signIn(user);
    await tc.get("index");
    tc.assertResponse(":success");
  });

  it("does not redirect with valid user after failed first attempt", async () => {
    await tc.get("index");
    tc.assertResponse(":redirect");

    const user = await createUser();
    await user.confirm();

    await tc.signIn(user);
    await tc.get("index");
    tc.assertResponse(":success");
  });

  it("redirects if valid user signed out", async () => {
    const user = await createUser();
    await user.confirm();

    await tc.signIn(user);
    await tc.get("index");

    await tc.signOut(user);
    await tc.get("index");
    tc.assertRedirectedTo(newUserSessionPath);
  });

  it("respects custom failure app", async () => {
    const customFailureApp = class extends FailureApp {
      override async redirect(): Promise<void> {
        this.status = 300;
      }
    };

    await swap(Devise.wardenConfig!, { failureApp: customFailureApp }, async () => {
      await tc.get("index");
      tc.assertResponse(300);
    });
  });

  it("passes given headers from the failure app to the response", async () => {
    const customFailureApp = class extends FailureApp {
      override async respond(): Promise<void> {
        this.status = 401;
        (this.response.headers as { set(key: string, value: unknown): void }).set(
          "CUSTOMHEADER",
          1,
        );
      }
    };

    await swap(Devise.wardenConfig!, { failureApp: customFailureApp }, async () => {
      await tc.signIn(await createUser());
      await tc.get("index");
      expect(tc.response.headers.get("CUSTOMHEADER")).toEqual(1);
    });
  });

  it("returns the body of a failure app", async () => {
    await tc.get("index");

    expect(Test.isRails71AndUp() ? tc.response.body : "").toBeEmpty();
    expect(Test.isRails71AndUp() ? REDIRECT_BODY : tc.response.body).toEqual(REDIRECT_BODY);
  });

  it("returns the content type of a failure app", async () => {
    await tc.get("index", { params: { format: "json" } });

    expect(tc.response.mediaType).toContain("application/json");
  });

  it("defined Warden after_authentication callback should not be called when sign_in is called", async () => {
    await assertNothingRaised(async () => {
      try {
        Manager.afterAuthentication(() => {
          expect.fail("callback was called while it should not");
        });

        const user = await createUser();
        await user.confirm();
        await tc.signIn(user);
      } finally {
        Manager._afterSetUser().pop();
      }
    });
  });

  it("defined Warden before_logout callback should not be called when sign_out is called", async () => {
    await assertNothingRaised(async () => {
      try {
        Manager.beforeLogout(() => {
          expect.fail("callback was called while it should not");
        });
        const user = await createUser();
        await user.confirm();

        await tc.signIn(user);
        await tc.signOut(user);
      } finally {
        Manager._beforeLogout().pop();
      }
    });
  });

  it("before_failure call should work", async () => {
    try {
      let executed = false;
      Manager.beforeFailure(() => {
        executed = true;
      });

      const user = await createUser();
      await tc.signIn(user);

      await tc.get("index");
      expect(executed).toBeTruthy();
    } finally {
      Manager._beforeFailure().pop();
    }
  });

  it("allows to sign in with different users", async () => {
    const firstUser = await createUser();
    await firstUser.confirm();

    await tc.signIn(firstUser);
    await tc.get("index");
    expect(tc.response.body).toMatch(new RegExp(`User #${firstUser.id}`));
    await tc.signOut(firstUser);

    const secondUser = await createUser();
    await secondUser.confirm();

    await tc.signIn(secondUser);
    await tc.get("index");
    expect(tc.response.body).toMatch(new RegExp(`User #${secondUser.id}`));
  });

  it("creates a new warden proxy if the request object has changed", async () => {
    const oldWardenProxy = tc.warden();

    rbObjIvarSet(tc, "@request", TestRequest.create(class {}));

    const newWardenProxy = tc.warden();

    expect(newWardenProxy).not.toEqual(oldWardenProxy);
  });

  it("doesn't create a new warden proxy if the request object hasn't changed", () => {
    const oldWardenProxy = tc.warden();
    const newWardenProxy = tc.warden();

    expect(newWardenProxy).toEqual(oldWardenProxy);
  });
});

describe("TestControllerHelpersForStreamingControllerTest", () => {
  useDeviseSchema();

  class TestControllerHelpersForStreamingControllerTest extends TestCase {
    static {
      this.tests(StreamingController);
      include(this, ControllerHelpers);
    }
  }

  let tc: TestControllerHelpersForStreamingControllerTest;

  beforeEach(async ({ task }) => {
    tc = new TestControllerHelpersForStreamingControllerTest(task.name);
    await tc.beforeSetup();
    tc.routes = Trails.application!.routes();
  });

  it("doesn't hang when sending an authentication error response body", async () => {
    await tc.get("index");

    expect(Test.isRails71AndUp() ? tc.response.body : "").toBeEmpty();
    expect(Test.isRails71AndUp() ? REDIRECT_BODY : tc.response.body).toEqual(REDIRECT_BODY);
  });
});
