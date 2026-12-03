import { beforeEach, describe, it } from "vitest";
import { Duration } from "@blazetrails/activesupport";
import { toFs } from "@blazetrails/activesupport/core-ext/time/conversions";
import { travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { domId } from "@blazetrails/actionview";
import { block } from "@blazetrails/ruby-compat/hash";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import type { Message } from "../../../app/models/message.ts";
import type { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);

describe("Rooms::RefreshesControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("refresh includes new messages since the last known", async () => {
    let oldMessage!: Message;
    let newMessage!: Message;
    await travelTo(Duration.days(1).ago(), {}, async () => {
      oldMessage = await (
        await rooms("hq")
      ).messages.createBang({
        creator: await users("jason"),
        body: "Old message",
        client_message_id: "old",
      });
    });

    await travelTo(Duration.minutes(1).ago(), {}, async () => {
      newMessage = await (
        await rooms("hq")
      ).messages.createBang({
        creator: await users("jason"),
        body: "New message",
        client_message_id: "new",
      });
      await oldMessage.touch();
    });

    await t().get(t().roomRefreshUrl(await rooms("hq"), { format: "turbo_stream" }), {
      params: { since: toFs(Duration.minutes(10).ago(), "epoch") },
    });

    t().assertResponse(":success");

    t().assertSelect(
      "turbo-stream[action='append']",
      block(() => {
        t().assertSelect("#" + domId(newMessage));
        t().assertSelect("template", { count: 1 });
      }),
    );

    t().assertSelect(
      "turbo-stream[action='replace']",
      block(() => {
        t().assertSelect("#" + domId(oldMessage));
        t().assertSelect("template", { count: 1 });
      }),
    );
  });
});
