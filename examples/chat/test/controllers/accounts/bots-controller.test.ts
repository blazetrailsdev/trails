import { beforeEach, describe, expect, it } from "vitest";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import { User } from "../../../app/models/user.ts";
import { Webhook } from "../../../app/models/webhook.ts";

const users = (label: string) => fixture<User>("users", label);

describe("Accounts::BotsControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("index", async () => {
    await t().get(t().accountBotsUrl());
    t().assertResponse(":ok");
  });

  it("create", async () => {
    await t().get(t().newAccountBotUrl());
    t().assertResponse(":ok");

    await t().post(t().accountBotsUrl(), { params: { user: { name: "Bender's Friend" } } });
    t().assertRedirectedTo(t().accountBotsUrl());
    const bots = (User as unknown as { bot(): { last(): Promise<User | null> } }).bot();
    expect((await bots.last())!.name).toEqual("Bender's Friend");
  });

  it("update", async () => {
    await t().get(t().editAccountBotUrl(await users("bender")));
    t().assertResponse(":ok");

    await t().put(t().accountBotUrl(await users("bender")), {
      params: { user: { name: "Bender's New Friend" } },
    });
    t().assertRedirectedTo(t().accountBotsUrl());
    expect((await (await users("bender")).reload()).name).toEqual("Bender's New Friend");
  });

  it("destroy", async () => {
    await assertDifference(
      async () => await User.activeBots().count(),
      -1,
      async () => {
        await t().delete(t().accountBotUrl(await users("bender")));
      },
    );

    expect((await (await users("bender")).reload()).isDeactivated()).toBeTruthy();
  });

  it("remove webhook", async () => {
    await assertDifference(
      async () => (await Webhook.count()) as number,
      -1,
      async () => {
        await t().put(t().accountBotUrl(await users("bender")), {
          params: { user: { name: "Bender's New Friend", webook_url: "" } },
        });
        t().assertRedirectedTo(t().accountBotsUrl());
      },
    );
  });
});
