import { beforeEach, describe, expect, it } from "vitest";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { fixture, useIntegrationTest } from "../test-helper.ts";
import type { Membership } from "../../app/models/membership.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);
const memberships = (label: string) => fixture<Membership>("memberships", label);

describe("SearchesControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
    await (
      await rooms("designers")
    ).messages.createBang({
      body: "Hello world!",
      client_message_id: "search",
      creator: await users("david"),
    });
  });

  it("index initial view", async () => {
    await t().get(t().searchesUrl());

    t().assertResponse(":success");
    t().assertSelect(".message", { count: 0 });
  });

  it("finding reachable messages", async () => {
    await t().get(t().searchesUrl(), { params: { q: "hello" } });

    t().assertResponse(":success");
    t().assertSelect(".message", { text: /Hello world!/ });
  });

  it("operator words are searched for as words", async () => {
    await (
      await rooms("designers")
    ).messages.createBang({
      body: "Salt and pepper",
      client_message_id: "operators",
      creator: await users("david"),
    });

    await t().get(t().searchesUrl(), { params: { q: "salt AND" } });

    t().assertResponse(":success");
    t().assertSelect(".message", { text: /Salt and pepper/ });
  });

  it("searching for an operator word alone doesn't fail", async () => {
    for (const word of ["AND", "OR", "NOT"]) {
      await t().get(t().searchesUrl(), { params: { q: word } });

      t().assertResponse(":success");
      t().assertSelect(".message", { count: 0 });
    }
  });

  it("unreachable messages are not found", async () => {
    await (await memberships("david_designers")).destroyBang();

    await t().get(t().searchesUrl(), { params: { q: "hello" } });

    t().assertResponse(":success");
    t().assertSelect(".message", { count: 0 });
  });

  it("create saves the search term", async () => {
    await assertDifference(
      async () => (await (await users("david")).searches.count()) as number,
      +1,
      async () => {
        await t().post(t().searchesUrl(), { params: { q: "hello" } });
      },
    );

    t().assertRedirectedTo(t().searchesUrl({ q: "hello" }));
    expect(await (await users("david")).searches.isExists({ query: "hello" })).toBeTruthy();
  });

  it("clear search history", async () => {
    expect(await (await users("david")).searches.isAny()).toBeTruthy();

    await t().delete(t().clearSearchesUrl());

    expect(await (await users("david")).searches.isNone()).toBeTruthy();
  });
});
