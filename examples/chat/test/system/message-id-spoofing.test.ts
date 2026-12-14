import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { ApplicationSystemTestCase } from "../application-system-test-case.ts";
import { fixture } from "../test-helper.ts";
import { Message } from "../../app/models/message.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const users = (label: string) => fixture<User>("users", label);

const SCREENSHOT_DIR = fileURLToPath(new URL("../../tmp/screenshots/", import.meta.url));

const messageSelector = (messageId: unknown): string => `.message[data-message-id='${messageId}']`;

async function lastMessageBy(room: Room, user: User): Promise<Message> {
  return (await Message.uncached(
    async () =>
      await Message.where({ room_id: room.id, creator_id: user.id }).order("created_at").last(),
  )) as Message;
}

async function postMessageViaBrowser(
  page: Page,
  room: Room,
  body: string,
  clientMessageId: string,
): Promise<number> {
  return (await page.evaluate(`(function() {
    var xhr = new XMLHttpRequest();
    xhr.open('POST', '/rooms/${room.id}/messages', false);
    var token = document.querySelector('meta[name="csrf-token"]');
    if (token) { xhr.setRequestHeader('X-CSRF-Token', token.content); }
    xhr.setRequestHeader('Accept', 'text/vnd.turbo-stream.html');
    var fd = new FormData();
    fd.append('message[body]', ${JSON.stringify(body)});
    fd.append('message[client_message_id]', ${JSON.stringify(clientMessageId)});
    xhr.send(fd);
    return xhr.status;
  })()`)) as number;
}

async function editMessageViaBrowser(
  page: Page,
  room: Room,
  messageId: unknown,
  body: string,
): Promise<void> {
  await page.evaluate(`(function() {
    var fd = new FormData();
    fd.append('message[body]', ${JSON.stringify(body)});
    var headers = { 'Accept': 'text/html' };
    var token = document.querySelector('meta[name="csrf-token"]');
    if (token) { headers['X-CSRF-Token'] = token.content; }
    fetch('/rooms/${room.id}/messages/${messageId}', { method: 'PATCH', headers: headers, body: fd });
  })()`);
}

describe("MessageIdSpoofingTest", () => {
  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase("test");
    await t.setup();
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
    page = await t.page();
  });

  afterEach(async () => {
    await t.teardown();
  });

  it("a reused client_message_id cannot hijack the victim message", async () => {
    const room = await rooms("designers");

    await t.signIn(page, "jz@37signals.com");
    await t.joinRoom(page, room);
    await t.sendMessage(page, "Victim's real message");
    await expect
      .element(page.locator(".message[data-message-id]", { hasText: "Victim's real message" }))
      .toBeInTheDocument();

    const victimMessage = await lastMessageBy(room, await users("jz"));
    const victimClientId = victimMessage.client_message_id;
    const victimDbId = victimMessage.id;

    await page.screenshot({ path: `${SCREENSHOT_DIR}spoof-before.png` });

    await t.usingSession("attacker", async (attacker) => {
      await t.signIn(attacker, "kevin@37signals.com");
      await t.joinRoom(attacker, room);
      const attackerStatus = await postMessageViaBrowser(
        attacker,
        room,
        "HIJACKED BY ATTACKER",
        victimClientId,
      );
      expect(
        attackerStatus >= 200 && attackerStatus <= 299,
        `the colliding create should still succeed (got ${attackerStatus})`,
      ).toBeTruthy();

      const attackerDbId = await attacker
        .locator(".message[data-message-id]", { hasText: "HIJACKED BY ATTACKER" })
        .getAttribute("data-message-id");
      await editMessageViaBrowser(attacker, room, attackerDbId, "EDITED BY ATTACKER");
    });

    const attackerMessage = await lastMessageBy(room, await users("kevin"));
    const attackerDbId = attackerMessage.id;

    expect(attackerMessage.client_message_id).toBe(victimClientId);
    expect(attackerDbId).not.toBe(victimDbId);

    await expect
      .element(page.locator(messageSelector(attackerDbId), { hasText: "EDITED BY ATTACKER" }))
      .toBeInTheDocument();
    await expect
      .element(
        page.locator(`${messageSelector(victimDbId)} .message__body`, {
          hasText: "Victim's real message",
        }),
      )
      .toBeInTheDocument();
    await expect
      .element(page.locator(`${messageSelector(victimDbId)} .message__author`, { hasText: "JZ" }))
      .toBeInTheDocument();
    const count = await Message.uncached(async () => await room.messages.count());
    await expect.poll(() => page.locator(".message[data-message-id]").count()).toBe(count);

    await expect
      .element(
        page.locator(`${messageSelector(victimDbId)} .message__body`, { hasText: /ATTACKER/ }),
      )
      .not.toBeInTheDocument();

    await Message.uncached(async () => await victimMessage.reload());
    await (victimMessage as unknown as { richTextBody: Promise<unknown> }).richTextBody;
    expect(String(await (await victimMessage.body).toPlainText()).trim()).toBe(
      "Victim's real message",
    );

    await page.screenshot({ path: `${SCREENSHOT_DIR}spoof-after-fixed.png` });
  });

  it("a distinct client_message_id never alters the victim message", async () => {
    const room = await rooms("designers");

    await t.signIn(page, "jz@37signals.com");
    await t.joinRoom(page, room);
    await t.sendMessage(page, "Victim's untouched message");
    await expect
      .element(page.locator(".message[data-message-id]", { hasText: "Victim's untouched message" }))
      .toBeInTheDocument();

    const victimDbId = (await lastMessageBy(room, await users("jz"))).id;
    let attackerDbId: string | null = null;

    await t.usingSession("attacker", async (attacker) => {
      await t.signIn(attacker, "kevin@37signals.com");
      await t.joinRoom(attacker, room);
      const status = await postMessageViaBrowser(
        attacker,
        room,
        "Attacker's own message",
        "a-distinct-id",
      );
      expect(
        status >= 200 && status <= 299,
        `a non-colliding create should succeed (got ${status})`,
      ).toBeTruthy();

      attackerDbId = await attacker
        .locator(".message[data-message-id]", { hasText: "Attacker's own message" })
        .getAttribute("data-message-id");
      await editMessageViaBrowser(attacker, room, attackerDbId, "EDITED BY ATTACKER");
    });

    await expect
      .element(page.locator(messageSelector(attackerDbId), { hasText: "EDITED BY ATTACKER" }))
      .toBeInTheDocument();
    await expect
      .element(
        page.locator(`${messageSelector(victimDbId)} .message__body`, {
          hasText: "Victim's untouched message",
        }),
      )
      .toBeInTheDocument();
    await expect
      .element(
        page.locator(`${messageSelector(victimDbId)} .message__body`, {
          hasText: "EDITED BY ATTACKER",
        }),
      )
      .not.toBeInTheDocument();
  });
});
