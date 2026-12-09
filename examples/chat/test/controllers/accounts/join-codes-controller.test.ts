import { beforeEach, describe, it } from "vitest";
import { assertChanges } from "@blazetrails/activesupport/testing/assertions";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import type { Account } from "../../../app/models/account.ts";

const accounts = (label: string) => fixture<Account>("accounts", label);

describe("Accounts::JoinCodesControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("create new join code", async () => {
    await assertChanges(
      async () => (await (await accounts("signal")).reload()).join_code,
      null,
      {},
      async () => {
        await t().post(t().accountJoinCodeUrl());
        t().assertRedirectedTo(t().editAccountUrl());
      },
    );
  });

  it("only administrators can create new join codes", async () => {
    await t().signIn("jz");
    await t().post(t().accountJoinCodeUrl());
    t().assertResponse(":forbidden");
  });
});
