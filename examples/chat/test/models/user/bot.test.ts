import { afterEach, describe, expect, it, vi } from "vitest";
import { SecureRandom } from "@blazetrails/ruby-compat";
import { fixture, stubRequest, useTestCase } from "../../test-helper.ts";
import { WebhookJob } from "../../../app/jobs/bot/webhook-job.ts";
import type { Message } from "../../../app/models/message.ts";
import { User } from "../../../app/models/user.ts";
import type { Webhook } from "../../../app/models/webhook.ts";

describe("User::BotTest", () => {
  const t = useTestCase();
  afterEach(() => vi.restoreAllMocks());

  it("create bot", async () => {
    const token = "5M0aLYwQyBXOXa5Wsz6NZb11EE4tW2";
    vi.spyOn(SecureRandom, "alphanumeric").mockReturnValue(token);

    const bot = await User.createBotBang({ name: "Bender" });
    expect(bot.botKey()).toBe(`${bot.id}-${token}`);
  });

  it("reset bot key", async () => {
    const firstToken = "5M0aLYwQyBXOXa5Wsz6NZb11EE4tW2";
    vi.spyOn(SecureRandom, "alphanumeric").mockReturnValue(firstToken);

    const bot = await User.createBotBang({ name: "Bender" });
    expect(bot.botKey()).toBe(`${bot.id}-${firstToken}`);

    const secondToken = "R4kme9anwWRuz3sSoBXiB8Li8ioZPP";
    vi.spyOn(SecureRandom, "alphanumeric").mockReturnValue(secondToken);

    await bot.resetBotKey();
    expect(bot.botKey()).toBe(`${bot.id}-${secondToken}`);
  });

  it("authenticate", async () => {
    const bot = await User.createBotBang({ name: "Bender" });
    expect(await User.authenticateBot(bot.botKey())).toBeTruthy();
  });

  it("authenticate rejects a key without a token", async () => {
    const bot = await User.createBotBang({ name: "Bender" });
    await bot.updateColumn("bot_token", null);

    expect(await User.authenticateBot(`${bot.id}`)).toBeNull();
    expect(await User.authenticateBot(`${bot.id}-`)).toBeNull();
  });

  it("authenticate rejects a key with an empty token", async () => {
    const bot = await User.createBotBang({ name: "Bender" });
    await bot.updateColumn("bot_token", "");

    expect(await User.authenticateBot(`${bot.id}--anything`)).toBeNull();
  });

  it("deliver message by webhook", async () => {
    stubRequest("post", (await fixture<Webhook>("webhooks", "bender")).url!, { status: 200 });

    await t().performEnqueuedJobs({ only: WebhookJob }, async () => {
      await (
        await fixture<User>("users", "bender")
      ).deliverWebhookLater(await fixture<Message>("messages", "first"));
    });
  });
});
