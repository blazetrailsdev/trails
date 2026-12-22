import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { minutes } from "@blazetrails/activesupport";
import { travelBack, travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { Devise } from "@blazetrails/devise";
import { Time } from "@blazetrails/date";
import { InvalidOrExpiredTokenError } from "../../../lib/passwordless.js";
import { MessageEncryptorTokenizer } from "../../../lib/passwordless/tokenizers/message-encryptor-tokenizer.js";
import { freeze, start } from "../../support/timecop.js";

describe("Devise::Passwordless::MessageEncryptorTokenizer", () => {
  const describedClass = MessageEncryptorTokenizer;

  describe("encryption and decryption", () => {
    const user = { email: "email@example.com", toKey: () => [12345] };
    const userClass = {
      findBy: vi.fn<(conditions: { id: unknown }) => Promise<typeof user | null>>(),
      passwordlessExpireOldTokensOnSignIn: false,
    };

    beforeEach(() => {
      travelTo(start);

      vi.spyOn(Devise.Passwordless, "secretKey").mockReturnValue("sekret");
    });

    afterEach(() => {
      vi.restoreAllMocks();
      travelBack();
    });

    describe("user exists in database", () => {
      beforeEach(() => {
        userClass.findBy.mockResolvedValue(user);
      });

      it("can encrypt and decrypt a resource", async () => {
        const token = describedClass.encode(user);
        const [resource, data] = await describedClass.decode(token, userClass);

        const expectedDecrypt = {
          created_at: 1672531200.0,
          data: { resource: { email: "email@example.com", key: [12345] } },
        };

        expect(resource).toEqual(user);
        expect(data).toEqual(expectedDecrypt);
      });

      it("can encrypt and decrypt a resource with extra data supplied", async () => {
        const token = describedClass.encode(user, { extra: { foo: "bar" } });
        const [resource, data] = await describedClass.decode(token, userClass);

        const expectedDecrypt = {
          created_at: 1672531200.0,
          data: {
            resource: { email: "email@example.com", key: [12345] },
            extra: { foo: "bar" },
          },
        };

        expect(resource).toEqual(user);
        expect(data).toEqual(expectedDecrypt);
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

        describe("passing expire_duration", () => {
          it("raises InvalidOrExpiredTokenError if token is expired", async () => {
            const token = await freeze(start, () => describedClass.encode(user));
            await freeze(start.plus(minutes(4)), async () => {
              await expect(
                describedClass.decode(token, userClass, {
                  asOf: Time.current(),
                  expireDuration: minutes(5),
                }),
              ).resolves.not.toThrow();
            });
            await freeze(start.plus(minutes(6)), async () => {
              await expect(
                describedClass.decode(token, userClass, {
                  asOf: Time.current(),
                  expireDuration: minutes(5),
                }),
              ).rejects.toThrow(InvalidOrExpiredTokenError);
            });
          });
        });

        describe("passing expires_at", () => {
          it("raises InvalidOrExpiredTokenError if token is expired", async () => {
            const token = await freeze(start, () =>
              describedClass.encode(user, { expiresAt: start.plus(minutes(5)) }),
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

        describe("passing as_of", () => {
          it("raises InvalidOrExpiredTokenError if token is expired", async () => {
            const token = await freeze(start, () => describedClass.encode(user));
            await expect(
              describedClass.decode(token, userClass, {
                asOf: start.plus(minutes(5)),
                expireDuration: minutes(5),
              }),
            ).resolves.not.toThrow();
            await expect(
              describedClass.decode(token, userClass, {
                asOf: start.plus(minutes(6)),
                expireDuration: minutes(5),
              }),
            ).rejects.toThrow(InvalidOrExpiredTokenError);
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
