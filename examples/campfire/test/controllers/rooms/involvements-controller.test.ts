import { beforeEach, describe, it } from "vitest";
import { assertChanges } from "@blazetrails/activesupport/testing/assertions";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import type { Membership } from "../../../app/models/membership.ts";
import type { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);
const memberships = (label: string) => fixture<Membership>("memberships", label);

describe("Rooms::InvolvementsControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("show", async () => {
    await t().get(t().roomInvolvementUrl(await rooms("designers")));
    t().assertResponse(":success");
  });

  // CONVERGEABLE campfire-involvements-test-expects-cumulative-turbo-capture
  it.skip("update involvement sends turbo update when becoming visible and when going invisible", async () => {
    await t().assertTurboStreamBroadcasts(
      [await users("david"), "rooms"],
      { count: 1 },
      async () => {
        await assertChanges(
          async () => (await (await memberships("david_watercooler")).reload()).involvement,
          null,
          { from: "everything", to: "invisible" },
          async () => {
            await t().put(t().roomInvolvementUrl(await rooms("watercooler")), {
              params: { involvement: "invisible" },
            });
            t().assertRedirectedTo(t().roomInvolvementUrl(await rooms("watercooler")));
          },
        );
      },
    );

    await t().assertTurboStreamBroadcasts(
      [await users("david"), "rooms"],
      { count: 2 },
      async () => {
        await assertChanges(
          async () => (await (await memberships("david_watercooler")).reload()).involvement,
          null,
          { from: "invisible", to: "everything" },
          async () => {
            await t().put(t().roomInvolvementUrl(await rooms("watercooler")), {
              params: { involvement: "everything" },
            });
            t().assertRedirectedTo(t().roomInvolvementUrl(await rooms("watercooler")));
          },
        );
      },
    );
  });

  it("updating involvement does not send turbo update changing visible states", async () => {
    await t().assertNoTurboStreamBroadcasts([await users("david"), "rooms"], async () => {
      await assertChanges(
        async () => (await (await memberships("david_watercooler")).reload()).involvement,
        null,
        { from: "everything", to: "mentions" },
        async () => {
          await t().put(t().roomInvolvementUrl(await rooms("watercooler")), {
            params: { involvement: "mentions" },
          });
          t().assertRedirectedTo(t().roomInvolvementUrl(await rooms("watercooler")));
        },
      );
    });
  });

  it("updating involvement does not send turbo update for direct rooms", async () => {
    await t().assertNoTurboStreamBroadcasts([await users("david"), "rooms"], async () => {
      await assertChanges(
        async () => (await (await memberships("david_david_and_jason")).reload()).involvement,
        null,
        { from: "everything", to: "nothing" },
        async () => {
          await t().put(t().roomInvolvementUrl(await rooms("david_and_jason")), {
            params: { involvement: "nothing" },
          });
          t().assertRedirectedTo(t().roomInvolvementUrl(await rooms("david_and_jason")));
        },
      );
    });
  });

  it("a non-admin can update their room involvement", async () => {
    await t().signIn("jz");

    await assertChanges(
      async () => (await (await memberships("jz_designers")).reload()).involvement,
      null,
      { from: "everything", to: "mentions" },
      async () => {
        await t().put(t().roomInvolvementUrl(await rooms("designers")), {
          params: { involvement: "mentions" },
        });
        t().assertRedirectedTo(t().roomInvolvementUrl(await rooms("designers")));
      },
    );
  });
});
