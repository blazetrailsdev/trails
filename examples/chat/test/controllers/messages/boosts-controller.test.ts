import { beforeEach, describe, expect, it } from "vitest";
import { Notifications } from "@blazetrails/activesupport";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { domId } from "@blazetrails/actionview";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import type { Boost } from "../../../app/models/boost.ts";
import type { Message } from "../../../app/models/message.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const messages = (label: string) => fixture<Message>("messages", label);
const boosts = (label: string) => fixture<Boost>("boosts", label);

async function countQueries(block: () => Promise<unknown>): Promise<number> {
  let count = 0;
  const counter = (...args: unknown[]) => {
    const payload = args.at(-1) as { name?: string; cached?: boolean };
    if (!(payload.name === "SCHEMA" || payload.cached)) count += 1;
  };
  await Notifications.subscribed(counter, "sql.active_record", block);
  return count;
}

describe("Messages::BoostsControllerTest", () => {
  const t = useIntegrationTest();
  let message: Message;

  beforeEach(async () => {
    await t().signIn("david");
    message = await messages("first");
  });

  it("index wires the new boost link to the soft keyboard", async () => {
    await t().get(t().messageBoostsUrl(message));

    t().assertResponse(":success");
    t().assertSelect(".message__boost-inline a.boost__action[data-action='soft-keyboard#open']");
  });

  it("index looks up the boosters of all boosts at once", async () => {
    await message.boosts.createBang({ booster: await users("jason"), content: "🎉" });
    const queriesWithTwoBoosts = await countQueries(() => t().get(t().messageBoostsUrl(message)));

    const boost = await message.boosts.createBang({ booster: await users("kevin"), content: "👀" });
    expect(await countQueries(() => t().get(t().messageBoostsUrl(message)))).toEqual(
      queriesWithTwoBoosts,
    );
    t().assertSelect("#" + domId(boost));
  });

  it("create", async () => {
    await t().assertTurboStreamBroadcasts(
      [await message.room, "messages"],
      { count: 1 },
      async () => {
        await assertDifference(
          async () => (await message.boosts.count()) as number,
          1,
          async () => {
            await t().post(t().messageBoostsUrl(message, { format: "turbo_stream" }), {
              params: { boost: { content: "Morning!" } },
            });
            t().assertRedirectedTo(t().messageBoostsUrl(message));
          },
        );
      },
    );
  });

  it("destroy", async () => {
    await t().assertTurboStreamBroadcasts(
      [await message.room, "messages"],
      { count: 1 },
      async () => {
        await assertDifference(
          async () => (await message.boosts.count()) as number,
          -1,
          async () => {
            await t().delete(
              t().messageBoostUrl(message, await boosts("first"), { format: "turbo_stream" }),
            );
            t().assertResponse(":success");
          },
        );
      },
    );
  });
});
