import { beforeEach, describe, expect, it } from "vitest";
import { fixture, loadFixtures } from "../../test-helper.ts";
import { Account } from "../../../app/models/account.ts";

describe("Account::JoinableTest", () => {
  beforeEach(loadFixtures);

  it("new accounts get a joinable code", async () => {
    await Account.destroyAll();
    const account = (await Account.createBang({ name: "Chat" })) as Account;
    expect(account.join_code).toMatch(/\w{4}-\w{4}-\w{4}/);
  });

  it("accounts can reset join code", async () => {
    const signal = await fixture<Account>("accounts", "signal");
    const before = (await signal.reload()).join_code;
    await signal.resetJoinCode();
    expect((await signal.reload()).join_code).not.toEqual(before);
  });
});
