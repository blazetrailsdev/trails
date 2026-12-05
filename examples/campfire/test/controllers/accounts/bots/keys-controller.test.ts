import { beforeEach, describe, it } from "vitest";
import { assertChanges } from "@blazetrails/activesupport/testing/assertions";
import { fixture, useIntegrationTest } from "../../../test-helper.ts";
import type { User } from "../../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);

describe("Accounts::Bots::KeysControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("update", async () => {
    await assertChanges(
      async () => (await (await users("bender")).reload()).bot_token,
      null,
      {},
      async () => {
        await t().put(t().accountBotKeyUrl(await users("bender")));
        t().assertRedirectedTo(t().accountBotsUrl());
      },
    );
  });
});
