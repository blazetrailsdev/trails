import { beforeEach, describe, expect, it } from "vitest";
import { domId, PartialRenderer } from "@blazetrails/actionview";
import { MemoryStore, Notifications } from "@blazetrails/activesupport";
import { assertNoQueriesMatch } from "@blazetrails/activerecord/testing/query-assertions";
import { Trails } from "@blazetrails/trailties";
import { fixture, fixtureFileUpload, useIntegrationTest } from "../test-helper.ts";
import { MessagesController } from "../../app/controllers/messages-controller.ts";
import type { Boost } from "../../app/models/boost.ts";
import type { Message } from "../../app/models/message.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);
const messages = (label: string) => fixture<Message>("messages", label);
const boosts = (label: string) => fixture<Boost>("boosts", label);

type CacheHost = { cacheStore: unknown; performCaching: boolean };

describe("MessagesCachingTest", () => {
  const t = useIntegrationTest();
  const body = () => t().response.body;

  beforeEach(async () => {
    await t().signIn("david");
  });

  const withMemoryCache = async (block: () => Promise<void>) => {
    const controller = MessagesController as unknown as CacheHost;
    const oldCache = Trails.cache;
    const oldCollectionCache = PartialRenderer.collectionCache;
    const oldControllerCache = controller.cacheStore;
    const oldCaching = controller.performCaching;

    try {
      Trails.cache = new MemoryStore();
      PartialRenderer.setCollectionCache(Trails.cache);
      controller.cacheStore = Trails.cache;
      controller.performCaching = true;
      await block();
    } finally {
      Trails.cache = oldCache;
      PartialRenderer.setCollectionCache(oldCollectionCache as never);
      controller.cacheStore = oldControllerCache;
      controller.performCaching = oldCaching;
    }
  };

  const boostIds = (message: Message) =>
    (
      t().cssSelect(`#${domId(message, "boosts")} .boost`) as unknown as {
        get(name: string): string;
      }[]
    ).map((it) => it.get("id"));

  it("cached pages skip presentation queries and refresh edited messages", async () => {
    await withMemoryCache(async () => {
      await t().get(t().roomMessagesUrl(await rooms("watercooler")));
      t().assertResponse(":success");
      const original = body();

      await assertNoQueriesMatch(
        /action_text_rich_texts|active_storage_attachments|boosts/,
        async () => {
          await t().get(t().roomMessagesUrl(await rooms("watercooler")));
        },
      );
      t().assertResponse(":success");
      expect(body()).toEqual(original);

      await (await messages("fourth")).updateBang({ body: "Updated cached message" });
      await t().get(t().roomMessagesUrl(await rooms("watercooler")));
      t().assertResponse(":success");
      t().assertSelect("#" + domId(await messages("fourth")), { text: /Updated cached message/ });
    });
  });

  it("boosts are cached inside their message instead of one fragment each", async () => {
    await withMemoryCache(async () => {
      const cacheKeys: unknown[] = [];
      const subscriber = Notifications.subscribe(
        /^cache_(read|read_multi|write|write_multi)\.active_support$/,
        (...args: unknown[]) => {
          const payload = args.at(-1) as { key: unknown };
          const key = payload.key;
          if (key instanceof Map) cacheKeys.push(...key.keys());
          else if (Array.isArray(key)) cacheKeys.push(...key);
          else if (key !== null && typeof key === "object") cacheKeys.push(...Object.keys(key));
          else if (key != null) cacheKeys.push(key);
        },
      );
      try {
        await t().get(t().roomMessagesUrl(await rooms("watercooler")));
        t().assertResponse(":success");
        t().assertSelect("#" + domId(await boosts("fourth_by_bender")));
        t().assertSelect("#" + domId(await boosts("thirteenth")));
        expect(cacheKeys.filter((k) => /messages\/boosts\/_boost/.test(String(k)))).toHaveLength(0);

        const boost = await (
          await messages("fourth")
        ).boosts.createBang({
          booster: await users("jason"),
          content: "🎉",
        });
        await t().get(t().roomMessagesUrl(await rooms("watercooler")));
        const refreshed = body();

        await Trails.cache!.clear();
        await t().get(t().roomMessagesUrl(await rooms("watercooler")));
        expect(body()).toEqual(refreshed);
        t().assertSelect(`#${domId(await messages("fourth"))} #${domId(boost)}`, { text: /🎉/ });
      } finally {
        Notifications.unsubscribe(subscriber);
      }
    });
  });

  it("messages render their preloaded boosts in order without querying them again", async () => {
    const earlier = await (
      await messages("fourth")
    ).boosts.createBang({
      booster: await users("jason"),
      content: "🥇",
      created_at: new Date(Date.now() - 86_400_000),
    });
    const inOrder = [domId(earlier), domId(await boosts("fourth_by_bender"))];

    await assertNoQueriesMatch(/ORDER BY "boosts"/, async () => {
      await t().get(t().roomMessagesUrl(await rooms("watercooler")));
    });
    t().assertResponse(":success");
    expect(boostIds(await messages("fourth"))).toEqual(inOrder);

    await t().get(t().messageBoostsUrl(await messages("fourth")));
    expect(boostIds(await messages("fourth"))).toEqual(inOrder);
  });

  it("a page of messages loads whether their previews were made along with the messages, not one at a time", async () => {
    const room = await rooms("watercooler");
    for (let copy = 0; copy < 2; copy++) {
      for (const [file, contentType] of Object.entries({
        "moon.jpg": "image/jpeg",
        "alpha-centuri.mov": "video/quicktime",
      })) {
        await (
          room.messages as unknown as {
            createWithAttachmentBang(a: Record<string, unknown>): Promise<Message>;
          }
        ).createWithAttachmentBang({
          creator: await users("david"),
          client_message_id: `${copy}-${file}`,
          attachment: fixtureFileUpload(file, contentType),
        });
      }
    }

    await assertNoQueriesMatch(/"active_storage_\w+"\."(id|blob_id|record_id)" = \?/, async () => {
      await t().get(t().roomMessagesUrl(room));
    });
    t().assertResponse(":success");
    t().assertSelect("img[src*='moon.jpg']", { count: 2 });
    t().assertSelect("video[poster]", { count: 2 });
  });
});
