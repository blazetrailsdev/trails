import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { minutes } from "@blazetrails/activesupport";
import { travelBack, travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Devise } from "@blazetrails/devise";
import { MessageVerifier } from "@blazetrails/activesupport/message-verifier";
import { GlobalID, Identification, SignedGlobalID } from "@blazetrails/globalid";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { InvalidOrExpiredTokenError } from "../../../lib/passwordless.js";
import { SignedGlobalIDTokenizer } from "../../../lib/passwordless/tokenizers/signed-global-id-tokenizer.js";
import { freeze, start } from "../../support/timecop.js";

describe("Devise::Passwordless::SignedGlobalIDTokenizer", () => {
  const describedClass = SignedGlobalIDTokenizer;

  describe("encryption and decryption", () => {
    const secret = "s3Krit";

    class User {
      static {
        include(this, Identification);
      }

      email: string | null = null;
      id: number | null = null;

      toKey(): unknown[] {
        return [this.id];
      }

      static get primaryKey(): string {
        return "id";
      }

      static get passwordlessLoginWithin() {
        return minutes(5);
      }

      static async find(_id: unknown): Promise<User | null> {
        return null;
      }
    }

    let user: User;
    const userClass = User;

    beforeEach(() => {
      travelTo(start);
      vi.spyOn(Devise.Passwordless, "secretKey").mockReturnValue(secret);
      const verifier = new MessageVerifier(secret);
      vi.spyOn(SignedGlobalID, "verifier", "get").mockReturnValue(verifier);

      vi.spyOn(GlobalID, "app", "get").mockReturnValue("foo");
      constSet(TopLevel, "User", User);

      user = new User();
      user.id = 12345;
      user.email = "email@example.com";
    });

    afterEach(() => {
      vi.restoreAllMocks();
      rbModRemoveConst(TopLevel, "User");
      travelBack();
    });

    describe("user exists in database", () => {
      beforeEach(() => {
        vi.spyOn(userClass, "find").mockImplementation(async () => user);
      });

      it("can encrypt and decrypt a resource", async () => {
        const token = describedClass.encode(user);
        const [resource, data] = await describedClass.decode(token, userClass);

        expect(resource).toEqual(user);
        expect(data).toEqual({});
      });

      it("raises InvalidOrExpiredTokenError if token is expired", async () => {
        const token = await freeze(start, () => describedClass.encode(user));
        await freeze(start.plus(minutes(21)), async () => {
          await expect(describedClass.decode(token, userClass)).rejects.toThrow(
            InvalidOrExpiredTokenError,
          );
        });
      });

      describe("custom expiration", () => {
        describe("setting Devise.passwordless_login_within", () => {
          beforeEach(() => {
            vi.spyOn(Devise, "passwordlessLoginWithin", "get").mockReturnValue(minutes(5));
          });

          it("raises InvalidOrExpiredTokenError if token is expired", async () => {
            const token = await freeze(start, () => describedClass.encode(user));
            await freeze(start.plus(minutes(4)), async () => {
              await expect(describedClass.decode(token, userClass)).resolves.not.toThrow();
            });
            await freeze(start.plus(minutes(6)), async () => {
              await expect(describedClass.decode(token, userClass)).rejects.toThrow(
                InvalidOrExpiredTokenError,
              );
            });
          });
        });

        describe("passing expires_in", () => {
          it("raises InvalidOrExpiredTokenError if token is expired", async () => {
            const token = await freeze(start, () =>
              describedClass.encode(user, { expiresIn: minutes(5) }),
            );
            await freeze(start.plus(minutes(4)), async () => {
              await expect(describedClass.decode(token, userClass)).resolves.not.toThrow();
            });
            await freeze(start.plus(minutes(6)), async () => {
              await expect(describedClass.decode(token, userClass)).rejects.toThrow(
                InvalidOrExpiredTokenError,
              );
            });
          });
        });

        describe("passing expires_at", () => {
          it("raises InvalidOrExpiredTokenError if token is expired", async () => {
            const token = await freeze(start, () =>
              describedClass.encode(user, {
                expiresAt: Temporal.Instant.from("2023-01-01T00:05:00Z"),
              }),
            );
            await freeze(start.plus(minutes(4)), async () => {
              await expect(describedClass.decode(token, userClass)).resolves.not.toThrow();
            });
            await freeze(start.plus(minutes(6)), async () => {
              await expect(describedClass.decode(token, userClass)).rejects.toThrow(
                InvalidOrExpiredTokenError,
              );
            });
          });
        });
      });
    });

    describe("decode", () => {
      describe("with invalid token", () => {
        describe("(nil token)", () => {
          const token = null;

          it("raises InvalidOrExpiredTokenError", async () => {
            await expect(describedClass.decode(token, userClass)).rejects.toThrow(
              InvalidOrExpiredTokenError,
            );
          });
        });

        describe("(blank token)", () => {
          const token = "";

          it("raises InvalidOrExpiredTokenError", async () => {
            await expect(describedClass.decode(token, userClass)).rejects.toThrow(
              InvalidOrExpiredTokenError,
            );
          });
        });

        describe("(invalid token)", () => {
          const tokens = ["asdf", "asdf:asdf", ":asdf", "asdf:", "asdf:asdf:asdf", ":"];

          it("raises InvalidOrExpiredTokenError", async () => {
            for (const token of tokens) {
              await expect(describedClass.decode(token, userClass)).rejects.toThrow(
                InvalidOrExpiredTokenError,
              );
            }
          });
        });
      });
    });
  });
});
