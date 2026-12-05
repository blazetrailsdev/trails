import { beforeEach, describe, expect, it } from "vitest";
import { fixture, useIntegrationTest } from "../test-helper.ts";
import type { Account } from "../../app/models/account.ts";
import { User } from "../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const accounts = (label: string) => fixture<Account>("accounts", label);

describe("AccountsControllerTest", () => {
  const t = useIntegrationTest();
  const body = () => t().response.body;

  const listedUserIds = () =>
    [...body().matchAll(/href="\/users\/(\d+)"/g)].map((m) => parseInt(m[1], 10));

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("edit", async () => {
    await t().get(t().editAccountUrl());
    t().assertResponse(":ok");
  });

  it("edit shows whether room creation is restricted to administrators", async () => {
    await t().get(t().editAccountUrl());
    t().assertSelect("label.switch input.switch__input[type=checkbox]:not([checked])");

    await (
      await accounts("signal")
    ).updateBang({
      settings: { restrict_room_creation_to_administrators: true },
    });

    await t().get(t().editAccountUrl());
    t().assertSelect(
      "label.switch input.switch__input[type=checkbox][checked][data-action='change->form#submit']",
    );
  });

  it("edit groups administrators separately from members with a divider", async () => {
    await t().get(t().editAccountUrl());

    t().assertResponse(":ok");

    t().assertSelect("turbo-frame#account_users hr.separator.full-width");

    const administrators = [(await users("david")).name, (await users("jason")).name];
    const members = [(await users("jz")).name, (await users("kevin")).name];

    const responseBody = body();

    const dividerPosition = responseBody.indexOf('hr class="separator full-width"');
    expect(dividerPosition, "Divider should exist in the response").toBeGreaterThanOrEqual(0);

    for (const name of administrators) {
      const namePosition = responseBody.indexOf(`<strong>${name}</strong>`);
      expect(
        namePosition,
        `Administrator ${name} should appear in the response`,
      ).toBeGreaterThanOrEqual(0);
      expect(
        namePosition < dividerPosition,
        `Administrator ${name} should appear before the divider`,
      ).toBe(true);
    }

    for (const name of members) {
      const namePosition = responseBody.indexOf(`<strong>${name}</strong>`);
      expect(namePosition, `Member ${name} should appear in the response`).toBeGreaterThanOrEqual(
        0,
      );
      expect(namePosition > dividerPosition, `Member ${name} should appear after the divider`).toBe(
        true,
      );
    }
  });

  it("edit lists a page of members and the next page carries on from it", async () => {
    await User.insertAll(
      Array.from({ length: 501 }, (_, i) => ({
        name: `Member ${i}`,
        email_address: `member${i}@37signals.com`,
      })),
    );
    await (await users("kevin")).bannedBang();

    await t().get(t().editAccountUrl());
    const firstPage = listedUserIds();
    await t().get(t().accountUsersUrl({ page: 2, format: "turbo_stream" }));
    const nextPage = listedUserIds();

    expect(nextPage).not.toEqual([]);
    const ids = (await (
      User.where({ status: ["active", "banned"] }) as unknown as {
        withoutBots(): { ids(): Promise<unknown[]> };
      }
    )
      .withoutBots()
      .ids()) as number[];
    expect([...firstPage, ...nextPage].sort((a, b) => a - b)).toEqual(
      [...ids].sort((a, b) => a - b),
    );
  });

  it("update", async () => {
    expect((await users("david")).isAdministrator()).toBe(true);

    await t().put(t().accountUrl(), { params: { account: { name: "Different" } } });

    t().assertRedirectedTo(t().editAccountUrl());
    expect((await accounts("signal")).name).toEqual("Different");
  });

  it("non-admins cannot update", async () => {
    await t().signIn("kevin");
    expect((await users("kevin")).isMember()).toBe(true);

    await t().put(t().accountUrl(), { params: { account: { name: "Different" } } });
    t().assertResponse(":forbidden");
  });
});
