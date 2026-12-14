import { beforeEach, describe, expect, it } from "vitest";
import { useTestCase } from "../test-helper.ts";
import { Account } from "../../app/models/account.ts";
import { FirstRun } from "../../app/models/first-run.ts";
import { Room } from "../../app/models/room.ts";
import { User } from "../../app/models/user.ts";

describe("FirstRunTest", () => {
  useTestCase();

  beforeEach(async () => {
    await Account.destroyAll();
    await Room.destroyAll();
    await User.destroyAll();
  });

  const createFirstRunUser = () =>
    FirstRun.createBang({
      name: "User",
      email_address: "user@example.com",
      password: "secret123456",
    });

  it("creating makes first user an administrator", async () => {
    const user = await createFirstRunUser();
    expect(user.isAdministrator()).toBeTruthy();
  });

  it("first user has access to first room", async () => {
    const user = await createFirstRunUser();
    expect(await user.rooms.isOne()).toBeTruthy();
  });

  it("first room is an open room", async () => {
    await createFirstRunUser();
    expect((await Room.first())!.isOpen()).toBeTruthy();
  });
});
