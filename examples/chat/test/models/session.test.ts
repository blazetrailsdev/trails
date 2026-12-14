import { describe, expect, it } from "vitest";
import {
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { RecordInvalid } from "@blazetrails/activerecord";
import { useTestCase, fixture } from "../test-helper.ts";
import { Session } from "../../app/models/session.ts";
import { User } from "../../app/models/user.ts";

describe("SessionTest", () => {
  useTestCase();

  it("start a session", async () => {
    const david = await fixture<User>("users", "david");
    await assertDifference(
      async () => (await david.sessions.count()) as number,
      +1,
      () => david.sessions.createBang({ user_agent: "This device", ip_address: "127.0.0.1" }),
    );
  });

  it("a session doesn't start on a password checked before it changed", async () => {
    const user = (await User.find((await fixture<User>("users", "david")).id)) as User;
    await ((await User.find(user.id)) as User).updateBang({ password: "a new secret123456" });

    await assertNoDifference(
      async () => (await Session.count()) as number,
      async () => {
        await expect(
          user.sessions.createBang({ user_agent: "This device", ip_address: "127.0.0.1" }),
        ).rejects.toThrow(RecordInvalid);
      },
    );
  });
});
