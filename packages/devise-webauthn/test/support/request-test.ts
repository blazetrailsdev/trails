import { afterEach, beforeEach, expect } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { include } from "@blazetrails/ruby-compat/include";
import { IntegrationHelpers } from "@blazetrails/devise/test/integration-helpers.js";
import { I18n } from "@blazetrails/activesupport";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { WebAuthn } from "@blazetrails/webauthn";
import { fixtures } from "../../../activerecord/test/support/use-fixtures.js";
import { teardown } from "./teardown.js";
import { Account } from "../internal/app/models/account.js";

export const PASSWORD = "password123";

type RouteHelpers = Record<
  | `${"" | "new" | "destroy"}${"A" | "a"}ccount${string}Path`
  | `${"" | "new" | "destroy"}${"A" | "a"}ccount${string}Url`
  | "rootPath",
  (...args: unknown[]) => string
>;

export type Json = Record<string, unknown>;

export interface RequestTest extends RouteHelpers {
  signIn(resource: unknown, options?: { scope?: string }): void;
  signOut(resourceOrScope: unknown): void;
}

export class RequestTest extends IntegrationTest {
  static {
    include(this, IntegrationHelpers);
  }

  assertNotRedirectedTo(path: string): void {
    expect(this.response.location ?? "").not.toContain(path);
  }

  json(): Json {
    return this.response.parsedBody().toHash() as Json;
  }

  async sessionValue(key: string): Promise<unknown> {
    return (await this.request.session.get(key)) ?? null;
  }

  async flashValue(key: string): Promise<unknown> {
    return (await this.request.flash).get(key) ?? null;
  }

  async currentAccount(): Promise<Account | null> {
    return await (
      this.controller as unknown as { currentAccount(): Promise<Account | null> }
    ).currentAccount();
  }
}

export function requestTest(): { readonly t: RequestTest } {
  let t!: RequestTest;
  fixtures({});

  beforeEach(async () => {
    const name = expect.getState().currentTestName!;
    t = new RequestTest(name);
    Object.defineProperty(t, name, { value: () => undefined });
    await t.beforeSetup();
  });

  afterEach(async () => {
    await teardown(t);
  });

  return {
    get t() {
      return t;
    },
  };
}

export async function createAccount(attributes: Record<string, unknown> = {}): Promise<Account> {
  return (await Account.createBang({
    email: "test@example.com",
    password: PASSWORD,
    ...attributes,
  })) as Account;
}

export function translate(key: string): string {
  return I18n.t(key) as string;
}

export function randomChallenge(): string {
  return WebAuthn.configuration().encoder.encode(SecureRandom.randomBytes(32));
}

export function encode(value: string): string {
  return WebAuthn.configuration().encoder.encode(new TextEncoder().encode(value));
}

export function decode(value: string): Uint8Array {
  return WebAuthn.configuration().encoder.decode(value);
}

export function origin(): string {
  return [...WebAuthn.configuration().allowedOrigins!][0];
}
