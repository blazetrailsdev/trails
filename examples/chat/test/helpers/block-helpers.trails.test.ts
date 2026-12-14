import { describe, expect, it } from "vitest";
import { Nokogiri } from "@blazetrails/nokogiri";
import { fixture, fixtureFileUpload, useIntegrationTest } from "../test-helper.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

describe("BlockHelpersTest", () => {
  const t = useIntegrationTest();

  const page = async (path: string): Promise<ReturnType<typeof Nokogiri.HTML5.fragment>> => {
    await t().get(path);
    expect(t().response.status).toBe(200);
    const html = String(await t().response.body);
    expect(html).not.toContain("Promise");
    return Nokogiri.HTML5.fragment(html);
  };

  const assertTranslationButtons = async (path: string, count: number): Promise<void> => {
    const html = await page(path);
    expect(html.css("details > summary.btn > img.color-icon").length).toBe(count);
    expect(html.css("details > .language-list-menu > dl.language-list").length).toBe(count);
  };

  it("translation buttons render their summary and menu", async () => {
    await assertTranslationButtons("/session/new", 2);

    await t().signIn("david");
    await assertTranslationButtons("/users/me/profile", 5);
    await assertTranslationButtons("/account/bots/new", 2);
  });

  it("an attachment without a preview renders its download and share buttons", async () => {
    const room = await fixture<Room>("rooms", "designers");
    const message = await room.messages.createBang({
      creator: await fixture<User>("users", "jason"),
      client_message_id: "0015",
      attachment: fixtureFileUpload("moon.jpg", "image/jpeg"),
    });

    await t().signIn("david");
    const html = await page(`/rooms/${room.id}`);
    const buttons = `#message_${message.id} .gap-half`;
    expect(html.css(`${buttons} > a.message__action-btn > img`).length).toBe(1);
    expect(html.css(`${buttons} > button[data-controller=web-share] > img`).length).toBe(1);
  });
});
