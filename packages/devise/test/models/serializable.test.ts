import "../test-helper.js";
import { beforeEach, describe, expect, it } from "vitest";
import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { useDeviseSchema } from "../orm/active-record.js";
import { createUser } from "../support/helpers.js";
import type { User } from "../trails-app/app/active-record/user.js";

describe("SerializableTest", () => {
  useDeviseSchema();

  let user: User;

  beforeEach(async () => {
    user = await createUser();
  });

  function assertKey(key: string, subject: Record<string, unknown>): void {
    expect(key in subject, `Expected ${rbInspect(subject)} to have key ${rbInspect(key)}`).toBe(
      true,
    );
  }

  function assertNoKey(key: string, subject: Record<string, unknown>): void {
    expect(key in subject, `Expected ${rbInspect(subject)} to not have key ${rbInspect(key)}`).toBe(
      false,
    );
  }

  function fromJson(options: Record<string, unknown> | null = null): Record<string, unknown> {
    return (
      ActiveSupportJSON.decode(JSON.stringify(user.asJson(options as never))) as {
        user: Record<string, unknown>;
      }
    ).user;
  }

  it("should not include unsafe keys on JSON", () => {
    const keys = Object.keys(fromJson()).filter((key) => !key.includes("id"));
    expect(keys.sort()).toEqual([
      "created_at",
      "email",
      "facebook_token",
      "updated_at",
      "username",
    ]);
  });

  it("should not include unsafe keys on JSON even if a new except is provided", () => {
    assertNoKey("email", fromJson({ except: "email" }));
    assertNoKey("confirmation_token", fromJson({ except: "email" }));
  });

  it("should include unsafe keys on JSON if a force_except is provided", () => {
    assertNoKey("email", fromJson({ forceExcept: "email" }));
    assertKey("confirmation_token", fromJson({ forceExcept: "email" }));
  });

  it("should not include unsafe keys in inspect", () => {
    expect(user.inspect()).toMatch(/email/);
    expect(user.inspect()).not.toMatch(/confirmation_token/);
  });

  it("should accept frozen options", () => {
    assertKey(
      "username",
      (
        user.asJson(
          Object.freeze({ only: "username", except: Object.freeze(["email"]) }) as never,
        ) as unknown as { user: Record<string, unknown> }
      ).user,
    );
  });
});
