import { beforeEach, describe, it } from "vitest";
import { fixture, useIntegrationTest } from "../test-helper.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);

describe("WelcomeControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("redirects to the first created visible room the user has access to", async () => {
    await t().get(t().rootUrl());

    t().assertRedirectedTo(t().roomUrl(await (await users("david")).rooms.original()));
  });

  it("redirects to the last room visited, if we have one", async () => {
    t().cookies.set("last_room", String((await rooms("watercooler")).id));

    await t().get(t().rootUrl());

    t().assertRedirectedTo(t().roomUrl(await rooms("watercooler")));
  });
});
