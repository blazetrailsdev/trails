import { beforeEach, describe, expect, it } from "vitest";
import { RecordInvalid } from "@blazetrails/activerecord";
import { fixture, loadFixtures } from "../test-helper.ts";
import { Session } from "../../app/models/session.ts";
import { User } from "../../app/models/user.ts";

describe("SessionTest", () => {
  beforeEach(loadFixtures);

  it("start a session", async () => {
    const david = await fixture<User>("users", "david");
    const before = (await david.sessions.count()) as number;
    await david.sessions.createBang({ user_agent: "This device", ip_address: "127.0.0.1" });
    expect(await david.sessions.count()).toBe(before + 1);
  });

  it("a session doesn't start on a password checked before it changed", async () => {
    const user = (await User.find((await fixture<User>("users", "david")).id)) as User;
    await ((await User.find(user.id)) as User).updateBang({ password: "a new secret123456" });

    const before = await Session.count();
    await expect(
      user.sessions.createBang({ user_agent: "This device", ip_address: "127.0.0.1" }),
    ).rejects.toThrow(RecordInvalid);
    expect(await Session.count()).toBe(before);
  });
});
