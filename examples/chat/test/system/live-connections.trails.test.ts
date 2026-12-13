import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionCable } from "@blazetrails/actioncable";
import type { Base as Server } from "@blazetrails/actioncable/server/base";
import type { Page, WebSocket } from "playwright";
import { ApplicationSystemTestCase } from "../application-system-test-case.ts";
import { fixture } from "../test-helper.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const users = (label: string) => fixture<User>("users", label);

/** The cable sockets a page opens from now on, with the disconnect messages each received. */
function cableSockets(page: Page): { socket: WebSocket; disconnects: unknown[] }[] {
  const sockets: { socket: WebSocket; disconnects: unknown[] }[] = [];
  page.on("websocket", (socket) => {
    if (!socket.url().endsWith("/cable")) return;
    const disconnects: unknown[] = [];
    sockets.push({ socket, disconnects });
    socket.on("framereceived", ({ payload }) => {
      const message = JSON.parse(String(payload)) as { type?: string };
      if (message.type === "disconnect") disconnects.push(message);
    });
  });
  return sockets;
}

describe("LiveConnectionsTest", () => {
  let t: ApplicationSystemTestCase;
  let page: Page;
  let designers: Room;

  const membershipOf = async (user: User) => await designers.memberships.findBy({ user });

  beforeEach(async () => {
    t = new ApplicationSystemTestCase("test");
    await t.setup();
    page = await t.page();
    designers = await rooms("designers");
    await t.signIn(page, "jz@37signals.com");
  });

  afterEach(async () => {
    await t.teardown();
  });

  it("messages, typing and presence reach another session in the same room", async () => {
    const kevinUser = await users("kevin");
    await t.joinRoom(page, designers);

    await t.usingSession("Kevin", async (kevin) => {
      await t.signIn(kevin, "kevin@37signals.com");
      await t.joinRoom(kevin, designers);
      await expect
        .poll(async () => (await membershipOf(kevinUser))!.isConnected(), { timeout: 10_000 })
        .toBe(true);

      await t.typeInComposer(kevin, "Anyone there?");
      const indicator = page.locator(".typing-indicator--active");
      await expect.element(indicator).toHaveTextContent(kevinUser.name);

      await t.clickOn(kevin, "send");
      await t.assertMessageText(page, "Anyone there?", { count: 1 });
      await expect.poll(() => indicator.count()).toBe(0);

      await kevin.goto("about:blank");
      await expect
        .poll(async () => (await membershipOf(kevinUser))!.isConnected(), { timeout: 10_000 })
        .toBe(false);
    });
  });

  it("removing a member closes their socket and no one else's", async () => {
    const sockets = cableSockets(page);
    await t.joinRoom(page, designers);

    await t.usingSession("Kevin", async (kevin) => {
      await t.signIn(kevin, "kevin@37signals.com");
      const kevinSockets = cableSockets(kevin);
      await t.joinRoom(kevin, designers);

      await (await membershipOf(await users("kevin")))!.destroy();

      await expect.poll(() => kevinSockets[0].socket.isClosed()).toBe(true);
      expect(sockets[0].socket.isClosed()).toBe(false);

      await t.sendMessage(page, "Just us now");
      await t.assertMessageText(page, "Just us now", { count: 1 });
      await t.assertMessageText(kevin, "Just us now", { count: 0 });
    });
  });

  it("a remote disconnect closes the user's live socket and tells it to reconnect", async () => {
    const sockets = cableSockets(page);
    await t.joinRoom(page, designers);

    await t.usingSession("Kevin", async (kevin) => {
      await t.signIn(kevin, "kevin@37signals.com");
      const kevinSockets = cableSockets(kevin);
      await t.joinRoom(kevin, designers);

      await (ActionCable.server() as Server).remoteConnections
        .where({ currentUser: await users("kevin") })
        .disconnect({ reconnect: true });

      await expect.poll(() => kevinSockets[0].socket.isClosed()).toBe(true);
      expect(kevinSockets[0].disconnects).toEqual([
        { type: "disconnect", reason: "remote", reconnect: true },
      ]);
      expect(sockets[0].socket.isClosed()).toBe(false);

      await expect.poll(() => kevinSockets.length, { timeout: 20_000 }).toBeGreaterThan(1);
      await t.waitForCableConnection(kevin);
    });
  });
});
