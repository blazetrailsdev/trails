import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Notifications, isBlank } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { SessionsController } from "../../lib/app/controllers/devise/sessions-controller.js";
import { ControllerHelpers } from "../../lib/test/controller-helpers.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { createUser, swap } from "../support/helpers.js";
import { ControllerTestCase } from "../support/http-method-compatibility.js";

describe("SessionsControllerTest", () => {
  useDeviseSchema();

  class SessionsControllerTest extends ControllerTestCase {
    static {
      this.tests(SessionsController);
      include(this, ControllerHelpers);
    }
  }

  let tc: Omit<SessionsControllerTest, "assertTemplate"> & {
    assertTemplate(options: string): void;
  };
  let subscription: ReturnType<typeof Notifications.subscribe>;

  beforeEach(async ({ task }) => {
    const templates: unknown[] = [];
    tc = Object.assign(new SessionsControllerTest(task.name), {
      assertTemplate: (options: string) => expect(templates).toContain(options),
    });
    await tc.beforeSetup();
    tc.routes = Trails.application!.routes();
    subscription = Notifications.subscribe("!render_template.action_view", (event) => {
      templates.push(event.payload.virtual_path);
    });
  });

  afterEach(() => {
    Notifications.unsubscribe(subscription);
  });

  it("#create doesn't raise unpermitted params when sign in fails", async () => {
    const subscriber = Notifications.subscribe(/unpermitted_parameters/, (event) => {
      expect.unreachable(`Unpermitted params: ${rbInspect(event.payload)}`);
    });
    try {
      tc.request.env["devise.mapping"] = Devise.mappings.user;
      await tc.request.session.set("user_return_to", "foo.bar");
      await createUser();
      await tc.post("create", {
        params: { user: { email: "wrong@email.com", password: "wrongpassword" } },
      });
      expect(tc.response.status).toEqual(200);
    } finally {
      Notifications.unsubscribe(subscriber);
    }
  });

  it("#create works even with scoped views", async () => {
    await swap(Devise, { scopedViews: true }, async () => {
      tc.request.env["devise.mapping"] = Devise.mappings.user;
      await tc.post("create");
      expect(tc.response.status).toEqual(200);
      tc.assertTemplate("users/sessions/new");
    });
  });

  it("#create delete the url stored in the session if the requested format is navigational", async () => {
    tc.request.env["devise.mapping"] = Devise.mappings.user;
    await tc.request.session.set("user_return_to", "foo.bar");

    const user = await createUser();
    await user.confirm();
    await tc.post("create", { params: { user: { email: user.email, password: user.password } } });
    expect(await tc.request.session.get("user_return_to")).toBeNil();
  });

  it("#create doesn't delete the url stored in the session if the requested format is not navigational", async () => {
    tc.request.env["devise.mapping"] = Devise.mappings.user;
    await tc.request.session.set("user_return_to", "foo.bar");

    const user = await createUser();
    await user.confirm();
    await tc.post("create", {
      params: { format: "json", user: { email: user.email, password: user.password } },
    });

    expect(await tc.request.session.get("user_return_to")).toEqual("foo.bar");
  });

  it("#create doesn't raise exception after Warden authentication fails when TestHelpers included", async () => {
    tc.request.env["devise.mapping"] = Devise.mappings.user;
    await tc.post("create", {
      params: { user: { email: "nosuchuser@example.com", password: "wevdude" } },
    });
    expect(tc.response.status).toEqual(200);
    tc.assertTemplate("devise/sessions/new");
  });

  it("#destroy doesn't set the flash and returns 204 status if the requested format is not navigational", async () => {
    tc.request.env["devise.mapping"] = Devise.mappings.user;
    const user = await createUser();
    await user.confirm();
    await tc.post("create", {
      params: { format: "json", user: { email: user.email, password: user.password } },
    });
    await tc.delete("destroy", { format: "json" });
    const notice = (await tc.flash()).get("notice");
    expect(
      isBlank(notice),
      `flash[:notice] should be blank, not ${rbInspect(notice)}`,
    ).toBeTruthy();
    expect(tc.response.status).toEqual(204);
  });

  it("#destroy returns 401 status if user is not signed in and the requested format is not navigational", async () => {
    tc.request.env["devise.mapping"] = Devise.mappings.user;
    await tc.delete("destroy", { format: "json" });
    expect(tc.response.status).toEqual(401);
  });

  it("#destroy returns 302 status if user is not signed in and the requested format is navigational", async () => {
    tc.request.env["devise.mapping"] = Devise.mappings.user;
    await tc.delete("destroy");
    expect(tc.response.status).toEqual(302);
  });
});
