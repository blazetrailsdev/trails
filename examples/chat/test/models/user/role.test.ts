import { describe, expect, it } from "vitest";
import { fixture, useTestCase } from "../../test-helper.ts";
import { Room } from "../../../app/models/room.ts";
import { User } from "../../../app/models/user.ts";

describe("User::RoleTest", () => {
  useTestCase();

  it("creating subsequent users makes them members", async () => {
    const user = (await User.createBang({
      name: "User",
      email_address: "user@example.com",
      password: "secret123456",
    })) as User;
    expect(user.isMember()).toBeTruthy();
  });

  it("can_administer?", () => {
    expect(new User({ role: "administrator" }).isCanAdminister()).toBeTruthy();

    expect(new User({ role: "member" }).isCanAdminister()).toBeFalsy();
    expect(new User().isCanAdminister()).toBeFalsy();
  });

  it("can administer a record", async () => {
    const member = new User({ role: "member" });
    expect(member.isCanAdminister(new Room({ creator: member }))).toBeTruthy();

    const anotherMember = new User({ role: "member" });
    expect(anotherMember.isCanAdminister(new Room({ creator: member }))).toBeTruthy();
    expect(anotherMember.isCanAdminister(await fixture<Room>("rooms", "designers"))).toBeFalsy();
  });
});
