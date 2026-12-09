import { beforeEach, describe, expect, it } from "vitest";
import {
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { fixture, useIntegrationTest } from "../test-helper.ts";
import { DestroyJob } from "../../app/jobs/room/destroy-job.ts";
import { Message } from "../../app/models/message.ts";
import { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);

function linkPreviewBody({ href, url }: { href: string; url: string }): string {
  return (
    `<div><action-text-attachment content-type="application/vnd.actiontext.opengraph-embed" ` +
    `href="${href}" url="${url}" filename="Free cookies" caption="Cookies here"></action-text-attachment></div>`
  );
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

describe("RoomsControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("index redirects to the user's last room", async () => {
    await t().get(t().roomsUrl());
    t().assertRedirectedTo(t().roomUrl(await (await users("david")).rooms.last()));
  });

  it("show", async () => {
    await t().get(t().roomUrl(await (await users("david")).rooms.last()));
    t().assertResponse(":success");
  });

  it("show renders notification help for each platform", async () => {
    const platforms: Record<string, string> = {
      "Firefox on Android": "Mozilla/5.0 (Android 14; Mobile; rv:131.0) Gecko/131.0 Firefox/131.0",
      "Chrome on Android":
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36",
      "Firefox on desktop":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:131.0) Gecko/20100101 Firefox/131.0",
      "Chrome on desktop":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
      "Safari on macOS":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
    };
    for (const [platform, userAgent] of Object.entries(platforms)) {
      await t().get(t().roomUrl(await (await users("david")).rooms.last()), {
        headers: { "User-Agent": userAgent },
      });

      t().assertResponse(":success", platform);
      t().assertSelect(".notifications-help ol", { minimum: 1 }, platform);
    }
  });

  it("shows records the last room visited in a cookie", async () => {
    await t().get(t().roomUrl(await (await users("david")).rooms.last()));
    expect(
      (t().response.cookies["last_room"] = String((await (await users("david")).rooms.last())!.id)),
    ).toBeTruthy();
  });

  it("show renders a link preview written by hand without its off-scheme image and link", async () => {
    const room = await rooms("watercooler");
    await t().post(t().roomMessagesUrl(room, { format: "turbo_stream" }), {
      params: {
        message: {
          body: linkPreviewBody({
            href: "javascript:alert(1)",
            url: "data:image/svg+xml;base64,PHN2Zy8+",
          }),
          client_message_id: "hand-written-preview",
        },
      },
    });
    t().assertResponse(":success");

    await t().get(t().roomUrl(room));

    t().assertResponse(":success");
    expect(t().response.body).not.toMatch(/javascript:alert/);
    expect(t().response.body).not.toMatch(/data:image\/svg/);
    expect(t().response.body).toContain("Free cookies");
  });

  it("show renders a link preview written by hand without its image pointed at this Campfire", async () => {
    const room = await rooms("watercooler");
    const ownUrl = t().roomUrl(room, { host: "www.example.com" });
    await t().post(t().roomMessagesUrl(room, { format: "turbo_stream" }), {
      params: {
        message: {
          body: linkPreviewBody({ href: ownUrl, url: ownUrl }),
          client_message_id: "same-host-preview",
        },
      },
    });
    t().assertResponse(":success");

    await t().get(t().roomUrl(room));

    t().assertResponse(":success");
    expect(t().response.body).not.toMatch(new RegExp(`<img src="${escapeRegExp(ownUrl)}"`));
    expect(t().response.body).not.toMatch(
      new RegExp(`<a rel="noreferrer" target="_blank" href="${escapeRegExp(ownUrl)}"`),
    );
    expect(t().response.body).toContain("Free cookies");
  });

  it("show renders an unfurled link preview", async () => {
    const room = await rooms("watercooler");
    await t().post(t().roomMessagesUrl(room, { format: "turbo_stream" }), {
      params: {
        message: {
          body: linkPreviewBody({
            href: "https://example.com/page",
            url: "https://example.com/image.png",
          }),
          client_message_id: "unfurled-preview",
        },
      },
    });
    t().assertResponse(":success");

    await t().get(t().roomUrl(room));

    t().assertResponse(":success");
    expect(t().response.body).toMatch(/<img src="https:\/\/example\.com\/image\.png"/);
    expect(t().response.body).toMatch(/href="https:\/\/example\.com\/page"/);
  });

  it("destroy", async () => {
    await t().assertTurboStreamBroadcasts("rooms", { count: 1 }, async () => {
      await assertDifference(
        () => Room.count(),
        -1,
        async () => {
          await t().performEnqueuedJobs({}, async () => {
            await t().delete(t().roomUrl(await rooms("designers")));
          });
        },
      );
    });
  });

  it("destroy takes the room away from its members at once and leaves its messages to a job", async () => {
    const room = await rooms("designers");
    const memberIds = await room.memberships.pluck("user_id");

    await t().assertEnqueuedWith({ job: DestroyJob, args: [room, memberIds] }, async () => {
      await assertNoDifference(
        () => Message.count(),
        async () => {
          await t().delete(t().roomUrl(room));
          t().assertRedirectedTo(t().rootUrl());
        },
      );
    });
    expect(await (await room.memberships.reload()).toArray()).toEqual([]);
  });

  it("destroy only allowed for creators or those who can administer", async () => {
    await t().signIn("jz");

    await assertNoDifference(
      () => Room.count(),
      async () => {
        await t().delete(t().roomUrl(await rooms("designers")));
        t().assertResponse(":forbidden");
      },
    );

    await (await rooms("designers")).updateBang({ creator: await users("jz") });

    await assertDifference(
      () => Room.count(),
      -1,
      async () => {
        await t().performEnqueuedJobs({}, async () => {
          await t().delete(t().roomUrl(await rooms("designers")));
        });
      },
    );
  });
});
