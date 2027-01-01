import { beforeEach, describe, expect, it } from "vitest";
import {
  assertContent,
  assertCurrentPath,
  routes,
  systemSession,
} from "../application-system-test-case.js";
import { Account } from "../internal/app/models/account.js";

describe("when the browser's prompt is cancelled", () => {
  const session = systemSession();

  beforeEach(async () => {
    const user = await Account.createBang({ email: "a@example.com", password: "password123" });
    session.t.signIn(user);
    await session.page.addInitScript(() => {
      const { credentials } = navigator;
      const create = credentials.create.bind(credentials);
      let cancelled = false;
      credentials.create = async (options) => {
        if (cancelled) return await create(options);
        cancelled = true;
        throw new DOMException("The operation was cancelled.", "NotAllowedError");
      };
    });
  });

  it("shows the browser's message, and the next try works", async () => {
    const messages: string[] = [];
    session.page.on("dialog", async (dialog) => {
      messages.push(dialog.message());
      await dialog.accept();
    });
    await session.visit(routes.newAccountPasskeyPath());
    await session.fillIn("Passkey name", { with: "My Passkey" });

    await session.clickButton("Create Passkey");

    await expect.poll(() => messages).toEqual(["The operation was cancelled."]);
    await assertCurrentPath(session, routes.newAccountPasskeyPath());

    await session.clickButtonAndWaitForPageLoad("Create Passkey");
    await assertContent(session, "Passkey created successfully.");
  });
});
