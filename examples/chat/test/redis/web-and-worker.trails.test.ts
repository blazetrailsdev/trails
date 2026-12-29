import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Redis } from "@blazetrails/redis";
import { Dir, env, Errno, File, FileUtils, Process, rbFSpawn } from "@blazetrails/ruby-compat";
import { TCPServer } from "@blazetrails/ruby-compat/socket";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";

const ROOT = File.expandPath("../..", import.meta.dirname);
const REDIS_URL = env.REDIS_URL ?? "redis://localhost:6379";
const ROOM_PAGE_SUBSCRIPTIONS = 8;

type Frame = { type?: string; identifier?: string; reason?: string; reconnect?: boolean };
type Cable = { closed: boolean; frames: Frame[]; subscribed: Set<string> };

const cables = new WeakMap<Page, Cable[]>();

async function freePort(): Promise<number> {
  const server = await TCPServer.new("127.0.0.1", 0);
  const [, port] = server.addr();
  server.close();
  return port;
}

describe("WebAndWorkerTest", () => {
  let dir: string;
  let url: string;
  let redis: Redis;
  let browser: Browser;
  let admin: Page;
  let member: Page;
  const pids: Record<string, number> = {};

  const log = (name: string) => `${dir}/${name}.log`;

  async function start(name: string, command: string, ...args: string[]): Promise<number> {
    return (pids[name] = await rbFSpawn(
      {
        NODE_ENV: undefined,
        TRAILS_ENV: "performance",
        SECRET_KEY_BASE: "dummy",
        REDIS_URL,
        PRIMARY_DATABASE_URL: `sqlite3:${dir}/primary.sqlite3?adapter=node-sqlite`,
        QUEUE_DATABASE_URL: `sqlite3:${dir}/queue.sqlite3?adapter=node-sqlite`,
      },
      command,
      ...args,
      { chdir: ROOT, pgroup: true, out: log(name), err: [":child", ":out"] },
    ));
  }

  async function stop(name: string): Promise<void> {
    const exited = Process.detach(pids[name]);
    try {
      Process.kill("TERM", pids[name]);
    } catch (error) {
      if (!(error instanceof Errno.ESRCH)) throw error;
    }
    await exited.value();
  }

  async function printLogs(): Promise<void> {
    for (const name of Object.keys(pids)) {
      console.error(`${name}:\n${(await File.readAsync(log(name))).slice(-10_000)}`);
    }
  }

  async function waitForServer(): Promise<void> {
    await vi.waitFor(async () => expect((await fetch(`${url}/up`)).status).toBe(200), {
      timeout: 60_000,
      interval: 250,
    });
  }

  async function openPage(context: BrowserContext): Promise<Page> {
    const page = await context.newPage();
    const opened: Cable[] = [];
    cables.set(page, opened);
    page.on("websocket", (socket) => {
      if (!socket.url().endsWith("/cable")) return;
      const cable: Cable = { closed: false, frames: [], subscribed: new Set() };
      opened.push(cable);
      socket.on("close", () => (cable.closed = true));
      socket.on("framereceived", ({ payload }) => {
        const frame = JSON.parse(String(payload)) as Frame;
        cable.frames.push(frame);
        if (frame.type === "confirm_subscription") cable.subscribed.add(frame.identifier!);
      });
      socket.on("framesent", ({ payload }) => {
        const { command, identifier } = JSON.parse(String(payload)) as Record<string, string>;
        if (command === "unsubscribe") cable.subscribed.delete(identifier);
      });
    });
    return page;
  }

  async function signIn(emailAddress: string): Promise<Page> {
    const page = await openPage(
      await browser.newContext({ viewport: { width: 1400, height: 1400 } }),
    );
    await page.goto(`${url}/session/new`);
    await page.fill("[name=email_address]", emailAddress);
    await page.fill("[name=password]", "password");
    await page.click("[name=log_in]");
    await page.waitForURL((to) => !to.pathname.startsWith("/session"));
    return page;
  }

  async function joinRoom(page: Page, roomId: number): Promise<Cable> {
    const before = cables.get(page)!.length;
    await page.goto(`${url}/rooms/${roomId}`);
    await expect
      .poll(() => cables.get(page)!.slice(before).at(-1)?.subscribed.size)
      .toBe(ROOM_PAGE_SUBSCRIPTIONS);
    return cables.get(page)!.at(-1)!;
  }

  async function type(page: Page, text: string): Promise<void> {
    const editor = page.locator("#composer lexxy-editor .lexxy-editor__content");
    await editor.click();
    await editor.pressSequentially(text);
  }

  const message = (page: Page, text: string) => page.locator(".message", { hasText: text });
  const unread = (page: Page, roomId: number) =>
    page.locator(`.rooms a.unread[href$="/rooms/${roomId}"]`);

  beforeAll(async () => {
    redis = new Redis({ url: REDIS_URL });
    expect(await redis.ping()).toBe("PONG");

    dir = Dir.mktmpdir("chat-redis-");
    url = `http://127.0.0.1:${await freePort()}`;

    try {
      await Process.wait(await start("prepare", "bin/trails", "db:prepare"));
      expect(Process.lastStatus!.isSuccess()).toBe(true);

      await start("web", "bin/trails", "server", "-b", "127.0.0.1", "-p", new URL(url).port);
      await waitForServer();
      await start("worker", "bin/jobs");

      browser = await chromium.launch();
      [admin, member] = await Promise.all([
        signIn("user1@example.com"),
        signIn("user2@example.com"),
      ]);
    } catch (error) {
      await printLogs();
      throw error;
    }
  }, 120_000);

  afterEach(async ({ task }) => {
    if (task.result?.state === "fail") await printLogs();
  });

  afterAll(async () => {
    try {
      await browser?.close();
      await redis?.close();
    } finally {
      await Promise.all(
        ["web", "worker", "reset-password"].filter((name) => name in pids).map(stop),
      );
      if (dir) await FileUtils.rmRf(dir);
    }
  });

  it("typing and a message reach the other browser, and web stores the message's fragment in Redis", async () => {
    await Promise.all([joinRoom(admin, 3), joinRoom(member, 3)]);
    const indicator = admin.locator(".typing-indicator--active");
    const fragments = async () => (await redis.keys("views/messages/_message*")).sort();
    const before = await fragments();
    if (before.length > 0) await redis.unlink(...before);

    await type(member, "Anyone there?");
    await expect.poll(() => indicator.textContent()).toContain("User 2");

    await member.click("#composer [name=send]");
    await expect.poll(() => message(admin, "Anyone there?").count()).toBe(1);
    await expect.poll(() => indicator.count()).toBe(0);

    const id = await message(admin, "Anyone there?").getAttribute("data-message-id");
    expect((await fragments()).filter((key) => key.includes(`/messages/${id}`))).toHaveLength(1);
  });

  it("a job's broadcast from worker marks the room unread, and presence in another tab marks it read", async () => {
    await Promise.all([joinRoom(admin, 3), joinRoom(member, 5)]);
    expect(await unread(member, 3).count()).toBe(0);

    await type(admin, "Come back");
    await admin.click("#composer [name=send]");
    await expect.poll(() => unread(member, 3).count(), { timeout: 20_000 }).toBe(1);

    const tab = await openPage(member.context());
    await joinRoom(tab, 3);
    await expect.poll(() => unread(member, 3).count()).toBe(0);
    await tab.close();
  });

  it("a remote disconnect closes the user's socket and no one else's", async () => {
    const [adminCable, memberCable] = await Promise.all([joinRoom(admin, 3), joinRoom(member, 3)]);

    const tab = await openPage(member.context());
    await tab.goto(`${url}/users/me/profile`);
    await tab.click("[data-action='sessions#logout:prevent']");

    await expect.poll(() => memberCable.closed).toBe(true);
    expect(memberCable.frames.filter(({ type }) => type === "disconnect")).toEqual([
      { type: "disconnect", reason: "remote", reconnect: true },
    ]);
    expect(adminCable.closed).toBe(false);

    await type(admin, "Still here");
    await admin.click("#composer [name=send]");
    await expect.poll(() => message(admin, "Still here").count()).toBe(1);
  });

  it("reset-password disconnects the user and exits", async () => {
    const adminCable = await joinRoom(admin, 3);

    await Process.wait(
      await start(
        "reset-password",
        "script/admin/reset-password",
        "user1@example.com",
        "a new secret123456",
      ),
    );

    expect(Process.lastStatus!.isSuccess()).toBe(true);
    expect(await File.readAsync(log("reset-password"))).toContain("Password has been reset\n");
    await expect.poll(() => adminCable.closed).toBe(true);
  });
});
