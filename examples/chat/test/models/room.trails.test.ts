import { describe, it } from "vitest";
import { assertQueriesMatch } from "@blazetrails/activerecord/testing/query-assertions";
import "../test-helper.ts";
import { Room } from "../../app/models/room.ts";

describe("RoomTest", () => {
  it("original orders by the quoted column", async () => {
    await Room.loadSchema();

    await assertQueriesMatch(/ORDER BY "rooms"\."created_at" ASC/, { count: 1 }, () =>
      Room.original(),
    );
  });
});
