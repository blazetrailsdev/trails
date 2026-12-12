import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { actsLike, days, seconds } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { swap } from "../support/helpers.js";
import { IntegrationTest } from "../support/http-method-compatibility.js";
import type { RouteHelpers } from "../support/integration.js";
import "../support/integration.js";
import { User } from "../trails-app/app/active-record/user.js";

useDeviseSchema();

let t: IntegrationTest & RouteHelpers;

beforeEach(async ({ task }) => {
  t = new IntegrationTest(task.name) as IntegrationTest & RouteHelpers;
  await t.beforeSetup();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await t.beforeTeardown();
});

describe("TrackableHooksTest", () => {
  it("trackable should not run model validations", async () => {
    await t.signInAsUser();
    expect(User.validationsPerformed).toBeFalsy();
  });

  it("current and last sign in timestamps are updated on each sign in", async () => {
    const user = await t.createUser();
    expect(user.current_sign_in_at).toBeNil();
    expect(user.last_sign_in_at).toBeNil();

    await t.signInAsUser();
    await user.reload();

    expect(actsLike.call(user.current_sign_in_at, "time")).toBeTruthy();
    expect(actsLike.call(user.last_sign_in_at, "time")).toBeTruthy();

    expect(user.current_sign_in_at).toEqual(user.last_sign_in_at);
    expect(cmp(user.current_sign_in_at, user.created_at)! >= 0).toBeTruthy();

    await t.delete(t.destroyUserSessionPath());
    const newTime = seconds(2).fromNow().utc();
    vi.spyOn(Time, "now").mockReturnValue(newTime);

    await t.signInAsUser();
    await user.reload();
    expect(cmp(user.current_sign_in_at, user.last_sign_in_at)! > 0).toBeTruthy();
  });

  it("current and last sign in remote ip are updated on each sign in", async () => {
    const user = await t.createUser();
    expect(user.current_sign_in_ip).toBeNil();
    expect(user.last_sign_in_ip).toBeNil();

    await t.signInAsUser();
    await user.reload();

    expect(user.current_sign_in_ip).toEqual("127.0.0.1");
    expect(user.last_sign_in_ip).toEqual("127.0.0.1");
  });

  it("current and last sign in remote ip returns original ip behind a non transparent proxy", async () => {
    const user = await t.createUser();

    const arbitraryIp = "200.121.1.69";
    await t.signInAsUser({}, () => {
      t.customHeaders = { HTTP_X_FORWARDED_FOR: arbitraryIp };
    });
    await user.reload();
    expect(user.current_sign_in_ip).toEqual(arbitraryIp);
    expect(user.last_sign_in_ip).toEqual(arbitraryIp);
  });

  it("increase sign in count", async () => {
    const user = await t.createUser();
    expect(user.sign_in_count).toEqual(0);

    await t.signInAsUser();
    await user.reload();
    expect(user.sign_in_count).toEqual(1);

    await t.delete(t.destroyUserSessionPath());
    await t.signInAsUser();
    await user.reload();
    expect(user.sign_in_count).toEqual(2);
  });

  it("does not update anything if user has signed out along the way", async () => {
    await swap(Devise, { allowUnconfirmedAccessFor: days(0) }, async () => {
      const user = await t.createUser({ confirm: false });
      await t.signInAsUser();

      await user.reload();
      expect(user.current_sign_in_at).toBeNil();
      expect(user.last_sign_in_at).toBeNil();
    });
  });

  it("do not track if devise.skip_trackable is set", async () => {
    const user = await t.createUser();
    await t.signInAsUser({}, () => {
      t.customHeaders = { "devise.skip_trackable": "1" };
    });
    await user.reload();
    expect(user.sign_in_count).toEqual(0);
    await t.delete(t.destroyUserSessionPath());

    await t.signInAsUser({}, () => {
      t.customHeaders = { "devise.skip_trackable": false };
    });
    await user.reload();
    expect(user.sign_in_count).toEqual(1);
  });
});
