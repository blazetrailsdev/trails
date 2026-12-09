import { afterEach, describe, expect, it } from "vitest";
import { minutes, seconds } from "@blazetrails/activesupport";
import { stubConst } from "@blazetrails/activesupport/testing/constant-stubbing";
import { travel, travelBack } from "@blazetrails/activesupport/testing/time-helpers";
import { fixture, useTestCase } from "../../test-helper.ts";
import type { Message } from "../../../app/models/message.ts";
import { Pagination } from "../../../app/models/message/pagination.ts";
import type { Room } from "../../../app/models/room.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);

describe("Message::PaginationTest", () => {
  useTestCase();
  afterEach(() => travelBack());

  it("messages updated since a time are the newest page of them, in creation order", async () => {
    const room = await rooms("watercooler");
    const [first, second, third] = await room.messages.ordered().first(3);

    await travel(minutes(1), {}, async () => {
      for (const message of [third, first, second]) await message.touch();

      await stubConst(Pagination as Record<string, unknown>, "PAGE_SIZE", 2, async () => {
        const page = await room.messages.pageUpdatedSince(seconds(30).ago());
        expect(page.map((m: Message) => m.id)).toEqual([second.id, third.id]);
      });
    });
  });
});
