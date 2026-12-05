import { beforeEach, describe, expect, it } from "vitest";
import {
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { fixture, useIntegrationTest } from "../../../test-helper.ts";
import { Boost } from "../../../../app/models/boost.ts";
import type { Message } from "../../../../app/models/message.ts";
import type { Room } from "../../../../app/models/room.ts";
import type { User } from "../../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);
const messages = (label: string) => fixture<Message>("messages", label);
const boosts = (label: string) => fixture<Boost>("boosts", label);

type JsonBoost = {
  id: number;
  content: string;
  booster: { id: number };
  message: { id: number; url: string };
};

describe("Messages::Boosts::ByBotsControllerTest", () => {
  const t = useIntegrationTest();
  let room: Room;
  let message: Message;
  let bot: User;

  beforeEach(async () => {
    room = await rooms("watercooler");
    message = await messages("fourth");
    bot = await users("bender");
  });

  const boostCount = async () => (await Boost.count()) as number;

  it("create adds a boost to the message and returns it", async () => {
    await assertDifference(
      async () => (await message.boosts.count()) as number,
      1,
      async () => {
        await t().post(t().roomBotMessageBoostsUrl(room, bot.botKey(), message), { params: "👀" });
        t().assertResponse(":created");
      },
    );

    const boost = (await message.boosts.last()) as Boost;
    expect(boost.content).toEqual("👀");
    expect((await boost.booster).id).toEqual(bot.id);

    const json = JSON.parse(t().response.body) as JsonBoost;
    expect(json.id).toEqual(boost.id);
    expect(json.content).toEqual("👀");
    expect(json.booster.id).toEqual(bot.id);
    expect(json.message.id).toEqual(message.id);
    expect(json.message.url).toEqual(t().roomMessageUrl(room, message));
  });

  it("create with text content", async () => {
    await assertDifference(boostCount, 1, async () => {
      await t().post(t().roomBotMessageBoostsUrl(room, bot.botKey(), message), { params: "Nice!" });
      t().assertResponse(":created");
    });

    expect(((await message.boosts.last()) as Boost).content).toEqual("Nice!");
  });

  it("create broadcasts the boost", async () => {
    await t().assertTurboStreamBroadcasts(
      [await message.room, "messages"],
      { count: 1 },
      async () => {
        await t().post(t().roomBotMessageBoostsUrl(room, bot.botKey(), message), { params: "👍" });
      },
    );
  });

  it("create without content", async () => {
    await assertNoDifference(boostCount, async () => {
      await t().post(t().roomBotMessageBoostsUrl(room, bot.botKey(), message));
      t().assertResponse(":unprocessable_content");

      await t().post(t().roomBotMessageBoostsUrl(room, bot.botKey(), message), { params: "   " });
      t().assertResponse(":unprocessable_content");
    });
  });

  it("create requires a valid bot key", async () => {
    await assertNoDifference(boostCount, async () => {
      await t().post(t().roomBotMessageBoostsUrl(room, "invalid-bot-key", message), {
        params: "👀",
      });
    });
    t().assertResponse(":redirect");
  });

  it("create is not found for a room the bot is not a member of", async () => {
    await assertNoDifference(boostCount, async () => {
      await t().post(
        t().roomBotMessageBoostsUrl(
          await rooms("designers"),
          bot.botKey(),
          await messages("first"),
        ),
        { params: "👀" },
      );
    });
    t().assertResponse(":not_found");
  });

  it("create is not found for a message outside the room", async () => {
    await assertNoDifference(boostCount, async () => {
      await t().post(t().roomBotMessageBoostsUrl(room, bot.botKey(), await messages("first")), {
        params: "👀",
      });
    });
    t().assertResponse(":not_found");
  });

  it("create can't be abused to post boosts as a regular user", async () => {
    const botKey = `${(await users("kevin")).id}-`;

    await assertNoDifference(boostCount, async () => {
      await t().post(t().roomBotMessageBoostsUrl(room, botKey, message), { params: "👀" });
    });
    t().assertResponse(":redirect");
  });

  it("destroy removes the bot's own boost", async () => {
    await assertDifference(boostCount, -1, async () => {
      await t().delete(
        t().roomBotMessageBoostUrl(room, bot.botKey(), message, await boosts("fourth_by_bender")),
      );
    });

    t().assertResponse(":no_content");
  });

  it("destroy broadcasts the removal", async () => {
    await t().assertTurboStreamBroadcasts(
      [await message.room, "messages"],
      { count: 1 },
      async () => {
        await t().delete(
          t().roomBotMessageBoostUrl(room, bot.botKey(), message, await boosts("fourth_by_bender")),
        );
      },
    );
  });

  it("destroy can't touch a boost the bot did not make", async () => {
    await assertNoDifference(boostCount, async () => {
      await t().delete(
        t().roomBotMessageBoostUrl(
          room,
          bot.botKey(),
          await messages("thirteenth"),
          await boosts("thirteenth"),
        ),
      );
    });

    t().assertResponse(":not_found");
  });

  it("destroy requires a valid bot key", async () => {
    await assertNoDifference(boostCount, async () => {
      await t().delete(
        t().roomBotMessageBoostUrl(
          room,
          "invalid-bot-key",
          message,
          await boosts("fourth_by_bender"),
        ),
      );
    });

    t().assertResponse(":redirect");
  });
});
