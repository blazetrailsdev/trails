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
    expect(user.isMember()).toBe(true);
  });

  it("can_administer?", () => {
    expect(new User({ role: "administrator" }).isCanAdminister()).toBe(true);

    expect(new User({ role: "member" }).isCanAdminister()).toBe(false);
    expect(new User().isCanAdminister()).toBe(false);
  });

  it("can administer a record", async () => {
    const member = new User({ role: "member" });
    expect(member.isCanAdminister(new Room({ creator: member }))).toBe(true);

    const anotherMember = new User({ role: "member" });
    expect(anotherMember.isCanAdminister(new Room({ creator: member }))).toBe(true);
    expect(anotherMember.isCanAdminister(await fixture<Room>("rooms", "designers"))).toBe(false);
  });
});
