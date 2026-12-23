import { beforeEach, describe, it } from "vitest";
import {
  assertNoQueriesMatch,
  assertQueriesMatch,
} from "@blazetrails/activerecord/testing/query-assertions";
import { fixture, useIntegrationTest } from "../test-helper.ts";
import type { Room } from "../../app/models/room.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);

describe("MessagesControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("index doesn't load the account", async () => {
    const url = t().roomMessagesUrl(await rooms("watercooler"));

    await assertNoQueriesMatch(/FROM "accounts"/, async () => {
      await t().get(url);
    });
    t().assertResponse(":success");
  });

  it("index orders by the quoted column, so its statement is prepared", async () => {
    const url = t().roomMessagesUrl(await rooms("watercooler"));

    await assertQueriesMatch(/ORDER BY "messages"\."created_at" DESC/, { count: 1 }, async () => {
      await t().get(url);
    });
    t().assertResponse(":success");
  });
});
