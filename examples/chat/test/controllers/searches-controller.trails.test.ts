import { beforeEach, describe, expect, it } from "vitest";
import { assertQueriesMatch } from "@blazetrails/activerecord/testing/query-assertions";
import { fixture, useIntegrationTest } from "../test-helper.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

describe("SearchesControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("the layout's logo links carry the account's version when the view doesn't load the account", async () => {
    await t().get(t().searchesUrl());

    t().assertResponse(":success");
    for (const rel of ["icon", "apple-touch-icon"]) {
      const [link] = t().cssSelect(`link[rel="${rel}"]`) as unknown as {
        get(name: string): string;
      }[];
      expect(link.get("href")).toMatch(/\/account\/logo\?v=\d+$/);
    }
  });

  it("a search orders the matches by the quoted id", async () => {
    await (
      await fixture<Room>("rooms", "designers")
    ).messages.createBang({
      body: "Hello world!",
      client_message_id: "search",
      creator: await fixture<User>("users", "david"),
    });

    await assertQueriesMatch(/ORDER BY "messages"\."id"/, { count: 1 }, async () => {
      await t().get(t().searchesUrl(), { params: { q: "hello" } });
    });
    t().assertResponse(":success");
  });
});
