import { beforeEach, describe, expect, it } from "vitest";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { ActionDispatch } from "@blazetrails/actionpack";
import { Trails } from "@blazetrails/trailties";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { CyclicBarrier } from "@blazetrails/ruby-compat/concurrent/cyclic-barrier";
import { useIntegrationTest } from "../test-helper.ts";
import { Account } from "../../app/models/account.ts";
import { Room } from "../../app/models/room.ts";
import { User } from "../../app/models/user.ts";

describe("FirstRunsControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await Account.destroyAll();
    await User.destroyAll();
    await Room.destroyAll();
  });

  it("new is permitted when no other users exit", async () => {
    await t().get(t().firstRunUrl());
    t().assertResponse(":success");
  });

  it("new is not permitted when account exist", async () => {
    await Account.createBang({ name: "Chat" });

    await t().get(t().firstRunUrl());
    t().assertRedirectedTo(t().rootUrl());
  });

  it("create", async () => {
    await assertDifference(
      async () => (await Room.count()) as number,
      1,
      async () => {
        await assertDifference(
          async () => (await User.count()) as number,
          1,
          async () => {
            await t().post(t().firstRunUrl(), {
              params: {
                account: { name: "37signals" },
                user: {
                  name: "New Person",
                  email_address: "new@37signals.com",
                  password: "secret123456",
                },
              },
            });
          },
        );
      },
    );

    t().assertRedirectedTo(t().rootUrl());

    expect(
      await (
        t().parsedCookies() as unknown as { signed: { get(k: string): Promise<unknown> } }
      ).signed.get("session_token"),
    ).toBeTruthy();
  });

  it("create is not vulnerable to race conditions", async () => {
    const numAttackers = 5;
    const url = t().firstRunUrl();
    const barrier = new CyclicBarrier(numAttackers);

    const threads = Array.from(
      { length: numAttackers },
      (_, i) =>
        new Thread(async () => {
          const session = new ActionDispatch.Integration.Session(Trails.application);
          await barrier.wait();

          await session.post(url, {
            params: {
              user: {
                name: `Attacker${i}`,
                email_address: `attacker${i}@example.com`,
                password: "password123",
              },
            },
          });
        }),
    );
    await Promise.all(threads.map((thread) => thread.join()));

    expect(
      await Account.count(),
      `Race condition allowed ${await Account.count()} accounts to be created!`,
    ).toEqual(1);
    expect(
      await User.where({ role: "administrator" }).count(),
      "Race condition allowed multiple admin users!",
    ).toEqual(1);
  });
});
