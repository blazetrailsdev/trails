import { beforeEach, describe, expect, it } from "vitest";
import {
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { fixture, useIntegrationTest } from "../test-helper.ts";
import type { Account } from "../../app/models/account.ts";
import { Open } from "../../app/models/rooms/open.ts";
import { Session } from "../../app/models/session.ts";
import { User } from "../../app/models/user.ts";

const accounts = (label: string) => fixture<Account>("accounts", label);
const users = (label: string) => fixture<User>("users", label);

describe("UsersControllerTest", () => {
  const t = useIntegrationTest();
  let joinCode: string;

  beforeEach(async () => {
    joinCode = (await accounts("signal")).join_code;
  });

  it("show", async () => {
    await t().signIn("david");
    await t().get(t().userUrl(await users("david")));
    t().assertResponse(":ok");
  });

  it("new", async () => {
    await t().get(t().joinUrl(joinCode));
    t().assertResponse(":success");
  });

  it("new does not allow a signed in user", async () => {
    await t().signIn("david");

    await t().get(t().joinUrl(joinCode));
    t().assertRedirectedTo(t().rootUrl());
  });

  it("new requires a join code", async () => {
    await t().get(t().joinUrl("not"));
    t().assertResponse(":not_found");
  });

  it("create", async () => {
    await assertDifference(
      async () => (await User.count()) as number,
      1,
      async () => {
        await t().post(t().joinUrl(joinCode), {
          params: {
            user: {
              name: "New Person",
              email_address: "new@37signals.com",
              password: "secret123456",
            },
          },
        });
      },
    );

    t().assertRedirectedTo(t().rootUrl());

    const user = (await User.last()) as User;
    const token = await (
      t().parsedCookies() as unknown as { signed: { get(k: string): Promise<unknown> } }
    ).signed.get("session_token");
    const session = (await Session.findBy({ token })) as Session;
    expect((await session.user).id).toEqual(user.id);
    expect((await user.rooms.toArray()).map((r) => r.id)).toEqual(
      (await Open.all().toArray()).map((r) => r.id),
    );
  });

  it("creating a new user with an existing email address will redirect to login screen", async () => {
    const david = await users("david");
    await assertNoDifference(
      async () => (await User.count()) as number,
      async () => {
        await t().post(t().joinUrl(joinCode), {
          params: {
            user: {
              name: "Another David",
              email_address: david.email_address,
              password: "secret123456",
            },
          },
        });
      },
    );

    t().assertRedirectedTo(t().newSessionUrl({ email_address: david.email_address }));
  });
});
