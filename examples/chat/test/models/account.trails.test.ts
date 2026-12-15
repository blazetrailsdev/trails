import { describe, expect, it } from "vitest";
import { useTestCase, fixture } from "../test-helper.ts";
import { Account } from "../../app/models/account.ts";

describe("AccountTest", () => {
  useTestCase();

  it("saving an account with no settings stores the settings default", async () => {
    const signal = await fixture<Account>("accounts", "signal");
    await signal.updateColumns({ settings: null });

    const account = await Account.find(signal.id);
    expect(account.readAttribute("settings")).toBeNull();
    await account.saveBang();

    expect((await account.reload()).readAttribute("settings")).toEqual({
      restrict_room_creation_to_administrators: false,
    });
  });
});
