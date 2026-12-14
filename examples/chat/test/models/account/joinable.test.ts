import { describe, expect, it } from "vitest";
import { assertChanges } from "@blazetrails/activesupport/testing/assertions";
import { useTestCase, fixture } from "../../test-helper.ts";
import { Account } from "../../../app/models/account.ts";

describe("Account::JoinableTest", () => {
  useTestCase();

  it("new accounts get a joinable code", async () => {
    await Account.destroyAll();
    const account = (await Account.createBang({ name: "Chat" })) as Account;
    expect(account.join_code).toMatch(/\w{4}-\w{4}-\w{4}/);
  });

  it("accounts can reset join code", async () => {
    const signal = await fixture<Account>("accounts", "signal");
    await assertChanges(
      async () => (await signal.reload()).join_code,
      null,
      {},
      () => signal.resetJoinCode(),
    );
  });
});
