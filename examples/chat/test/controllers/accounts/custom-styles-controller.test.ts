import { beforeEach, describe, expect, it } from "vitest";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import type { Account } from "../../../app/models/account.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const accounts = (label: string) => fixture<Account>("accounts", label);

describe("Accounts::CustomStylesControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("edit", async () => {
    await t().get(t().editAccountCustomStylesUrl());
    t().assertResponse(":ok");
  });

  it("update", async () => {
    expect((await users("david")).isAdministrator()).toBeTruthy();

    await t().put(t().accountCustomStylesUrl(), {
      params: { account: { custom_styles: ":root { --color-text: red; }" } },
    });

    t().assertRedirectedTo(t().editAccountCustomStylesUrl());
    expect((await accounts("signal")).custom_styles).toEqual(":root { --color-text: red; }");
  });

  it("non-admins cannot update", async () => {
    await t().signIn("kevin");
    expect((await users("kevin")).isMember()).toBeTruthy();

    await t().put(t().accountCustomStylesUrl(), {
      params: { account: { custom_styles: ":root { --color-text: red; }" } },
    });
    t().assertResponse(":forbidden");
  });
});
