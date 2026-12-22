import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { minutes } from "@blazetrails/activesupport";
import { travelBack, travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Devise } from "@blazetrails/devise";
import type { Time } from "@blazetrails/date";
import { ExpiredTokenError } from "../../../lib/passwordless.js";
import { MessageEncryptorTokenizer } from "../../../lib/passwordless/tokenizers/message-encryptor-tokenizer.js";
import { start } from "../../support/timecop.js";

describe("Devise::Passwordless::MessageEncryptorTokenizer", () => {
  let lastLogin: Time | null = null;
  class Trackable {
    email = "email@example.com";

    toKey(): unknown[] {
      return [12345];
    }

    get current_sign_in_at(): Time | null {
      return lastLogin;
    }
  }
  const user = new Trackable();
  const userClass = {
    findBy: async () => user,
    passwordlessExpireOldTokensOnSignIn: true,
  };

  beforeEach(() => {
    travelTo(start);
    vi.spyOn(Devise.Passwordless, "secretKey").mockReturnValue("sekret");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    travelBack();
    lastLogin = null;
    userClass.passwordlessExpireOldTokensOnSignIn = true;
  });

  it("expires a token created before the current sign in", async () => {
    const token = MessageEncryptorTokenizer.encode(user);
    lastLogin = start.plus(minutes(1));

    await expect(MessageEncryptorTokenizer.decode(token, userClass)).rejects.toThrow(
      ExpiredTokenError,
    );
  });

  it("keeps a token created after the current sign in, or with no sign in", async () => {
    const token = MessageEncryptorTokenizer.encode(user);

    expect((await MessageEncryptorTokenizer.decode(token, userClass))[0]).toBe(user);
    lastLogin = start.minus(minutes(1));
    expect((await MessageEncryptorTokenizer.decode(token, userClass))[0]).toBe(user);
  });

  it("ignores the current sign in when the option is off", async () => {
    const token = MessageEncryptorTokenizer.encode(user);
    lastLogin = start.plus(minutes(1));
    userClass.passwordlessExpireOldTokensOnSignIn = false;

    expect((await MessageEncryptorTokenizer.decode(token, userClass))[0]).toBe(user);
  });
});
