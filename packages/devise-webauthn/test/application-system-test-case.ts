import { afterEach, beforeEach, expect, vi } from "vitest";
import type { Page } from "playwright";
import { SystemTestCase } from "@blazetrails/actionpack/system-testing";
import { IntegrationHelpers } from "@blazetrails/devise/test/integration-helpers.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Trails } from "@blazetrails/trailties";
import { include } from "@blazetrails/ruby-compat/include";
import { WebAuthn } from "@blazetrails/webauthn";
import { teardownSystemTest } from "../../actionpack/test/support/teardown-system-test.js";
import { vite } from "../../actionpack/lib/action-dispatch/system-testing/server.js";
import "../../activerecord/test/support/test-setup-worker-db.js";
import "../../activerecord/test/support/test-setup-dy.js";
import "../../activerecord/test/cases/helper.js";
import { fixtures } from "../../activerecord/test/support/use-fixtures.js";
import "./spec-helper.js";
import {
  AuthenticatorHelpers,
  type VirtualAuthenticator,
} from "../lib/webauthn/test/authenticator-helpers.js";

vi.setConfig({ testTimeout: 60_000 });

vite.config.root = File.expandPath("internal", import.meta.dirname);
vite.config.server.host = "localhost";
vite.vitest = await import("vitest");
vite.createServer = (await import("vite")).createServer;
vite.playwright = await import("playwright");
await SystemTestCase.startApplication();
vite.appHost = vite.url!.replace("127.0.0.1", "localhost");
WebAuthn.configuration().allowedOrigins = [new URL(vite.appHost).origin];

export interface ApplicationSystemTestCase extends AuthenticatorHelpers {
  signIn(resource: unknown, options?: { scope?: string }): void;
}

export class ApplicationSystemTestCase extends SystemTestCase {
  static {
    include(this, IntegrationHelpers);
    include(this, AuthenticatorHelpers);
  }
}
ApplicationSystemTestCase.drivenBy("playwright", { using: "chromium" });

export const routes = Trails.application!.routes().urlHelpers() as unknown as Record<
  | "rootPath"
  | "newAccountSessionPath"
  | "newAccountPasskeyPath"
  | "newAccountTwoFactorAuthenticationPath"
  | "accountTwoFactorAuthenticationPath"
  | "newAccountSecondFactorWebauthnCredentialPath",
  () => string
>;

export class Session {
  t!: ApplicationSystemTestCase;
  page!: Page;
  authenticator!: VirtualAuthenticator;

  async visit(path: string): Promise<void> {
    await this.page.goto(new URL(path, vite.appHost).href, { waitUntil: "load" });
  }

  async fillIn(label: string, { with: value }: { with: string }): Promise<void> {
    await this.page.getByLabel(label, { exact: true }).fill(value);
  }

  async clickButton(name: string): Promise<void> {
    await this.page.getByRole("button", { name, exact: true }).click();
  }

  async clickButtonAndWaitForPageLoad(name: string): Promise<void> {
    await Promise.all([this.page.waitForEvent("load"), this.clickButton(name)]);
  }

  async cookie(name: string): Promise<string | null> {
    const cookies = await this.page.context().cookies();
    return cookies.find((cookie) => cookie.name === name)?.value ?? null;
  }
}

export async function assertCurrentPath({ page }: Session, path: string): Promise<void> {
  await expect.poll(() => new URL(page.url()).pathname).toBe(path);
}

export async function assertContent(
  { page }: Session,
  text: string,
  within = "body",
): Promise<void> {
  await expect.element(page.locator(within).first()).toHaveTextContent(text);
}

export async function assertNoContent(
  { page }: Session,
  text: string,
  within = "body",
): Promise<void> {
  await expect.poll(() => page.locator(within).first().textContent()).not.toContain(text);
}

export async function assertNoButton(
  { page }: Session,
  name: string,
  within = "body",
): Promise<void> {
  await expect
    .poll(() => page.locator(within).first().getByRole("button", { name, exact: true }).count())
    .toBe(0);
}

export function systemSession(): Session {
  const session = new Session();

  fixtures({});

  beforeEach(async () => {
    session.t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
    await session.t.beforeSetup();
    session.page = await session.t.page();
    session.authenticator = await session.t.addVirtualAuthenticator();
  });

  afterEach(async (context) => {
    await session.authenticator.removeVirtualAuthenticator();
    await teardownSystemTest(session.t, context);
  });

  return session;
}
