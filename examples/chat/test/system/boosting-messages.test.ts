import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { RecordIdentifier } from "@blazetrails/actionview/record-identifier.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.ts";
import { fixture } from "../test-helper.ts";
import type { Boost } from "../../app/models/boost.ts";
import type { Message } from "../../app/models/message.ts";
import type { Room } from "../../app/models/room.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const messages = (label: string) => fixture<Message>("messages", label);
const boosts = (label: string) => fixture<Boost>("boosts", label);

describe("BoostingMessagesTest", () => {
  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase("test");
    await t.setup();
    page = await t.page();
    await t.signIn(page, "kevin@37signals.com");
    await t.joinRoom(page, await rooms("designers"));
  });

  afterEach(async () => {
    await t.teardown();
  });

  async function fillInBoostInput(scope: Locator, text: string): Promise<void> {
    await t.clickOn(scope, "New boost");
    await scope.locator("[name='boost[content]']").filter({ visible: true }).fill(text);
  }

  async function assertBoostInputValue(scope: Locator, text: string): Promise<void> {
    await expect
      .element(scope.locator("[name='boost[content]']").filter({ visible: true }))
      .toHaveValue(text);
  }

  async function assertBoostText(scope: Locator, text: string): Promise<void> {
    await expect.element(scope.locator(".boost", { hasText: text })).toBeInTheDocument();
  }

  it("boosting a message", async () => {
    const message = t.withinMessage(page, await messages("third"));
    await t.revealMessageActions(message);
    await fillInBoostInput(message, "Good morning");
    await t.clickOn(message, "Submit");
    await assertBoostText(message, "Good morning");
  });

  it("deleting a boost", async () => {
    await t.usingSession("David", async (david) => {
      await t.signIn(david, "david@37signals.com");
      await t.joinRoom(david, await rooms("designers"));

      const boost = david.locator(`#${RecordIdentifier.domId(await boosts("first"))}`);
      await boost.locator("span", { hasText: "Hello" }).click();
      await expect
        .element(boost.locator("button", { hasText: "Delete this boost" }), { timeout: 5_000 })
        .toBeInTheDocument();
      await t.clickOn(boost, "Delete this boost");

      await expect
        .poll(async () => (await david.locator("body").innerText()).includes("Hello"))
        .toBe(false);
    });
  });

  it("message update preserves the input state", async () => {
    let message = t.withinMessage(page, await messages("third"));
    await t.assertMessageText(page, "Third time's a charm.");
    await t.revealMessageActions(message);
    await fillInBoostInput(message, "Hey!");

    await t.usingSession("JZ", async (jz) => {
      await t.signIn(jz, "jz@37signals.com");
      await t.joinRoom(jz, await rooms("designers"));

      const theirs = t.withinMessage(jz, await messages("third"));
      await t.revealMessageActions(theirs);
      await theirs.locator(".message__edit-btn").click();

      await t.fillInRichTextArea(theirs, "message_body", "Redacted!");
      await t.clickOn(theirs, "Save changes");
    });

    message = t.withinMessage(page, await messages("third"));
    await expect
      .element(message.locator(".message__body", { hasText: "Redacted!" }))
      .toBeInTheDocument();
    await assertBoostInputValue(message, "Hey!");
  });

  it("boost by another user preserves the input state", async () => {
    const message = t.withinMessage(page, await messages("third"));
    await t.assertMessageText(page, "Third time's a charm.");
    await t.revealMessageActions(message);
    await fillInBoostInput(message, "Hey!");

    await t.usingSession("David", async (david) => {
      await t.signIn(david, "david@37signals.com");
      await t.joinRoom(david, await rooms("designers"));

      const theirs = t.withinMessage(david, await messages("third"));
      await t.revealMessageActions(theirs);
      await fillInBoostInput(theirs, "Morning");
      await t.clickOn(theirs, "Submit");
      await assertBoostText(theirs, "Morning");
    });

    await t.performEnqueuedJobs();

    await assertBoostText(message, "Morning");
    await assertBoostInputValue(message, "Hey!");
  });
});
