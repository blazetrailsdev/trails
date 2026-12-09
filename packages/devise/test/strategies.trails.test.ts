import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionDispatch } from "@blazetrails/actionpack";
import { Proxy as WardenProxy, StrategiesBase } from "@blazetrails/warden";
import { Devise } from "../lib/index.js";
import { Proxy } from "../lib/hooks/proxy.js";
import { DatabaseAuthenticatable } from "../lib/strategies/database-authenticatable.js";

class Account {
  static skipSessionStorage = ["httpAuth"];
  static authenticationKeys = ["email"];
  static requestKeys: string[] = [];
  static httpAuthenticationKey: string | null = null;
  static found: Account | null = null;
  static conditions: unknown = null;

  static isHttpAuthenticatable(): boolean {
    return true;
  }

  static isParamsAuthenticatable(): boolean {
    return true;
  }

  static async findForDatabaseAuthentication(conditions: unknown): Promise<Account | null> {
    this.conditions = conditions;
    return this.found;
  }

  password: unknown = null;
  events: string[] = [];

  async isValidForAuthentication(block: () => unknown): Promise<unknown> {
    return block();
  }

  isValidPassword(password: unknown): boolean {
    return password === "secret";
  }

  unauthenticatedMessage(): string {
    return ":invalid";
  }

  afterDatabaseAuthentication(): void {
    this.events.push("afterDatabaseAuthentication");
  }
}

function strategy(env: Record<string, unknown>): DatabaseAuthenticatable {
  return new DatabaseAuthenticatable(
    { "rack.input": "", REQUEST_METHOD: "GET", PATH_INFO: "/", ...env },
    "account",
  );
}

describe("Devise::Strategies", () => {
  const paranoid = Devise.paranoid;

  beforeEach(() => {
    Devise._mappings["account"] = { to: Account } as never;
    Account.found = null;
    Account.conditions = null;
  });

  afterEach(() => {
    delete Devise._mappings["account"];
    Devise.paranoid = paranoid;
  });

  it("reads Warden::Mixins::Common#request as an ActionDispatch::Request", () => {
    expect(new StrategiesBase({}).request()).toBeInstanceOf(ActionDispatch.Request);
    expect(typeof WardenProxy.prototype.resetSessionBang).toBe("function");
    expect(typeof (WardenProxy.prototype as unknown as { cookies: unknown }).cookies).toBe(
      "function",
    );
  });

  it("raises when the scope has no mapping", () => {
    const orphan = new DatabaseAuthenticatable({}, "nobody");
    expect(() => orphan.mapping()).toThrow("Could not find mapping for nobody");
  });

  it("is valid for http auth and skips session storage", () => {
    const basic = strategy({ HTTP_AUTHORIZATION: `Basic ${btoa("jose@example.com:se:cret")}` });

    expect(basic.isValid()).toBe(true);
    expect(basic.authenticationHash).toEqual({ email: "jose@example.com" });
    expect(basic.authenticationType).toBe("httpAuth");
    expect(basic.password).toBe("se:cret");
    expect(basic.isStore()).toBe(false);
  });

  it("is not valid without credentials", () => {
    expect(strategy({}).isValid()).toBe(false);
  });

  it("succeeds with the record the model finds", async () => {
    const account = (Account.found = new Account());
    const basic = strategy({ HTTP_AUTHORIZATION: `Basic ${btoa("jose@example.com:secret")}` });
    basic.isValid();

    await basic.authenticateBang();

    expect(Account.conditions).toEqual({ email: "jose@example.com" });
    expect(basic.isSuccessful()).toBe(true);
    expect(basic.user).toBe(account);
    expect(account.events).toEqual(["afterDatabaseAuthentication"]);
  });

  it("fails with the record's message on a wrong password", async () => {
    Account.found = new Account();
    const basic = strategy({ HTTP_AUTHORIZATION: `Basic ${btoa("jose@example.com:wrong")}` });
    basic.isValid();

    await basic.authenticateBang();

    expect(basic.isSuccessful()).toBe(false);
    expect(basic.message).toBe(":invalid");
  });

  it("fails with not_found_in_database, or invalid when paranoid", async () => {
    const missing = strategy({ HTTP_AUTHORIZATION: `Basic ${btoa("jose@example.com:secret")}` });
    missing.isValid();
    await missing.authenticateBang();
    expect(missing.message).toBe(":not_found_in_database");

    Devise.paranoid = true;
    const paranoidMissing = strategy({
      HTTP_AUTHORIZATION: `Basic ${btoa("jose@example.com:secret")}`,
    });
    paranoidMissing.isValid();
    await paranoidMissing.authenticateBang();
    expect(paranoidMissing.message).toBe(":invalid");
  });
});

describe("Devise::Hooks::Proxy", () => {
  it("delegates cookies and request to warden and reads the session off the request", () => {
    const session = {};
    const request = { session };
    const jar = {};
    const proxy = new Proxy({ request: () => request, cookies: () => jar } as never);

    expect(proxy.request).toBe(request);
    expect(proxy.cookies()).toBe(jar);
    expect(proxy.session).toBe(session);
  });

  it("expires devise session data on sign out of every scope", async () => {
    const data: Record<string, unknown> = { "devise.token": 1, kept: 2 };
    const session = {
      keys: async () => Object.keys(data),
      delete: async (key: string) => delete data[key],
    };
    const calls: string[] = [];
    const proxy = new Proxy({
      request: () => ({ session }),
      user: async () => null,
      logout: async () => void calls.push("logout"),
      clearStrategiesCacheBang: () => void calls.push("clearStrategiesCache"),
      lockBang: () => void calls.push("lock"),
    } as never);

    expect(await proxy.signOutAllScopes()).toBe(false);
    expect(data).toEqual({ kept: 2 });
    expect(calls).toEqual(["logout", "clearStrategiesCache", "lock"]);
  });
});
