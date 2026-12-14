import { beforeEach, describe, expect, it } from "vitest";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);

describe("Accounts::UsersControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("update", async () => {
    expect((await users("david")).isAdministrator()).toBeTruthy();

    await t().put(t().accountUserUrl(await users("david")), {
      params: { user: { role: "administrator" } },
    });

    t().assertRedirectedTo(t().editAccountUrl());
    expect((await (await users("david")).reload()).isAdministrator()).toBeTruthy();
  });

  it("destroy", async () => {
    await assertDifference(
      async () => await User.active().count(),
      -1,
      async () => {
        await t().delete(t().accountUserUrl(await users("david")));
      },
    );

    t().assertRedirectedTo(t().editAccountUrl());
    expect(await User.active().findBy({ id: (await users("david")).id })).toBeNull();
  });

  it("non-admins cannot perform actions", async () => {
    await t().signIn("kevin");

    await t().put(t().accountUserUrl(await users("david")), {
      params: { user: { role: "administrator" } },
    });
    t().assertResponse(":forbidden");

    await t().delete(t().accountUserUrl(await users("david")));
    t().assertResponse(":forbidden");
  });
});
