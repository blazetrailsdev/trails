import "../test-helper.js";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RouteHelpers } from "../integration-tests-helper.js";
import "../integration-tests-helper.js";
import { useTransactionalTests } from "../orm/active-record.js";
import { teardown } from "../support/teardown.js";
import { Current, User } from "../trails-app/app/models/user.js";

describe("InvitationRemoveTest", () => {
  useTransactionalTests();

  let t: IntegrationTest & RouteHelpers;

  beforeEach(async ({ task }) => {
    t = new IntegrationTest(task.name) as typeof t;
    await t.beforeSetup();
  });

  afterEach(async () => {
    await teardown(t);
  });

  it("invited user can choose to remove his account/invite", async () => {
    await User.inviteBang({ email: "valid@email.com" });

    await t.visit(t.removeUserInvitationPath({ invitationToken: Current.token }));
    expect(t.currentPath).toEqual(t.rootPath());
    expect(t.isHasCss("p#notice", { text: "Your invitation was removed." })).toBeTruthy();

    await t.visit(t.removeUserInvitationPath({ invitationToken: Current.token }));
    expect(t.currentPath).toEqual(t.rootPath());
    expect(
      t.isHasCss("p#alert", { text: "The invitation token provided is not valid!" }),
    ).toBeTruthy();
  });

  it("accepted user cannot remove his account (by using the original invitation token)", async () => {
    const user = await User.inviteBang({ email: "valid@email.com" });
    const savedToken = Current.token;
    await user.acceptInvitationBang();

    await t.visit(t.removeUserInvitationPath({ invitationToken: savedToken }));
    expect(t.currentPath).toEqual(t.rootPath());
    expect(
      t.isHasCss("p#alert", { text: "The invitation token provided is not valid!" }),
    ).toBeTruthy();
  });
});
