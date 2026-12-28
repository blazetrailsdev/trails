import { beforeEach, describe, expect, it } from "vitest";
import { fixture, useIntegrationTest } from "../test-helper.ts";
import { ApplicationController } from "../../app/controllers/application-controller.ts";
import type { Account } from "../../app/models/account.ts";

const accounts = (label: string) => fixture<Account>("accounts", label);

describe("AccountsControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("update toggles restricting room creation to administrators", async () => {
    expect(
      (await (await accounts("signal")).reload()).isRestrictRoomCreationToAdministrators(),
    ).toBe(false);

    await t().put(t().accountUrl(), {
      params: { account: { settings: { restrict_room_creation_to_administrators: "true" } } },
    });
    t().assertRedirectedTo(t().editAccountUrl());
    expect(
      (await (await accounts("signal")).reload()).isRestrictRoomCreationToAdministrators(),
    ).toBe(true);

    await t().put(t().accountUrl(), {
      params: { account: { settings: { restrict_room_creation_to_administrators: "false" } } },
    });
    expect(
      (await (await accounts("signal")).reload()).isRestrictRoomCreationToAdministrators(),
    ).toBe(false);
  });

  it("no private concern method is an action", () => {
    expect(ApplicationController.actionMethods()).not.toContain("ensureCanAdminister");
  });
});
