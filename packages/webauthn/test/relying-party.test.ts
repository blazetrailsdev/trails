import { describe, expect, it, vi } from "vitest";
import { FakeAuthenticator } from "../lib/fake-authenticator.js";
import { FakeClient } from "../lib/fake-client.js";
import {
  configuration,
  configure,
  Credential,
  generateUserId,
  OriginVerificationError,
  RelyingParty,
  SignatureVerificationError,
} from "../lib/index.js";
import { createCredential, silenceWarnings } from "./spec-helper.js";

interface StoredCredential {
  webauthnId: string;
  publicKey: string;
  signCount: number;
}

const buildUser = () => ({
  id: generateUserId(),
  name: "John Doe",
  credentials: [] as StoredCredential[],
});

const ids = (user: { credentials: StoredCredential[] }) =>
  user.credentials.map((credential) => credential.webauthnId);

const stored = (
  relyingParty: RelyingParty,
  [webauthnId, publicKey]: [string, Uint8Array, number],
): StoredCredential => ({
  webauthnId,
  publicKey: relyingParty.encoder.encode(publicKey),
  signCount: 0,
});

function captureStderr(block: () => void): string {
  let stderr = "";
  const write = vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
    stderr += String(chunk);
    return true;
  });
  try {
    block();
  } finally {
    write.mockRestore();
  }
  return stderr;
}

describe("RelyingParty", () => {
  const setup = () => {
    const authenticator = new FakeAuthenticator();
    const adminRp = new RelyingParty({
      allowedOrigins: ["https://admin.example.test"],
      id: "admin.example.test",
      name: "Admin Application",
    });
    const adminFakeClient = new FakeClient("https://admin.example.test", { authenticator });
    return { authenticator, adminRp, adminFakeClient, user: buildUser() };
  };

  describe("#verify_registration", () => {
    describe("when user_presence", () => {
      describe("is not set", () => {
        it("correcly delegates its value to the response", () => {
          const { adminRp, adminFakeClient, user } = setup();
          const verify = vi.fn(() => true);
          vi.spyOn(Credential, "fromCreate").mockReturnValue({ verify } as never);
          const options = adminRp.optionsForRegistration({ user });
          const rawCredential = adminFakeClient.create({
            challenge: options.challenge(),
            rpId: adminRp.id,
          });

          adminRp.verifyRegistration(rawCredential, options.challenge());

          expect(verify).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ userPresence: null }),
          );
        });
      });

      describe("is set to false", () => {
        it("correcly delegates its value to the response", () => {
          const { adminRp, adminFakeClient, user } = setup();
          const verify = vi.fn(() => true);
          vi.spyOn(Credential, "fromCreate").mockReturnValue({ verify } as never);
          const options = adminRp.optionsForRegistration({ user });
          const rawCredential = adminFakeClient.create({
            challenge: options.challenge(),
            rpId: adminRp.id,
          });

          adminRp.verifyRegistration(rawCredential, options.challenge(), { userPresence: false });

          expect(verify).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ userPresence: false }),
          );
        });
      });

      describe("is set to true", () => {
        it("correcly delegates its value to the response", () => {
          const { adminRp, adminFakeClient, user } = setup();
          const verify = vi.fn(() => true);
          vi.spyOn(Credential, "fromCreate").mockReturnValue({ verify } as never);
          const options = adminRp.optionsForRegistration({ user });
          const rawCredential = adminFakeClient.create({
            challenge: options.challenge(),
            rpId: adminRp.id,
          });

          adminRp.verifyRegistration(rawCredential, options.challenge(), { userPresence: true });

          expect(verify).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ userPresence: true }),
          );
        });
      });
    });
  });

  describe("#verify_authentication", () => {
    describe("when user_presence", () => {
      describe("is not set", () => {
        it("correcly delegates its value to the response", async () => {
          const { adminRp, adminFakeClient } = setup();
          const verify = vi.fn(() => true);
          vi.spyOn(Credential, "fromGet").mockReturnValue({ verify } as never);
          const adminCredential = createCredential({
            client: adminFakeClient,
            relyingParty: adminRp,
          });
          const { webauthnId, publicKey } = stored(adminRp, adminCredential);
          const options = adminRp.optionsForAuthentication({ allow: [webauthnId] });
          const rawCredential = adminFakeClient.get({
            challenge: options.challenge(),
            rpId: adminRp.id,
            signCount: 1,
          });

          await adminRp.verifyAuthentication(rawCredential, options.challenge(), {
            publicKey,
            signCount: 0,
          });

          expect(verify).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ userPresence: null }),
          );
        });
      });

      describe("is set to false", () => {
        it("correcly delegates its value to the response", async () => {
          const { adminRp, adminFakeClient } = setup();
          const verify = vi.fn(() => true);
          vi.spyOn(Credential, "fromGet").mockReturnValue({ verify } as never);
          const adminCredential = createCredential({
            client: adminFakeClient,
            relyingParty: adminRp,
          });
          const { webauthnId, publicKey } = stored(adminRp, adminCredential);
          const options = adminRp.optionsForAuthentication({ allow: [webauthnId] });
          const rawCredential = adminFakeClient.get({
            challenge: options.challenge(),
            rpId: adminRp.id,
            signCount: 1,
          });

          await adminRp.verifyAuthentication(rawCredential, options.challenge(), {
            publicKey,
            signCount: 0,
            userPresence: false,
          });

          expect(verify).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ userPresence: false }),
          );
        });
      });

      describe("is set to true", () => {
        it("correcly delegates its value to the response", async () => {
          const { adminRp, adminFakeClient } = setup();
          const verify = vi.fn(() => true);
          vi.spyOn(Credential, "fromGet").mockReturnValue({ verify } as never);
          const adminCredential = createCredential({
            client: adminFakeClient,
            relyingParty: adminRp,
          });
          const { webauthnId, publicKey } = stored(adminRp, adminCredential);
          const options = adminRp.optionsForAuthentication({ allow: [webauthnId] });
          const rawCredential = adminFakeClient.get({
            challenge: options.challenge(),
            rpId: adminRp.id,
            signCount: 1,
          });

          await adminRp.verifyAuthentication(rawCredential, options.challenge(), {
            publicKey,
            signCount: 0,
            userPresence: true,
          });

          expect(verify).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ userPresence: true }),
          );
        });
      });
    });
  });

  describe("#origin", () => {
    const origin = (allowedOrigins: string[] | null) =>
      silenceWarnings(() => new RelyingParty({ allowedOrigins }).origin);

    describe("when relying party has only one allowed origin", () => {
      it("returns that allowed origin", () => {
        expect(origin(["https://admin.example.test"])).toBe("https://admin.example.test");
      });
    });

    describe("when relying party has multiple allowed origins", () => {
      it("is expected to be_nil", () => {
        expect(origin(["https://admin.example.test", "https://newadmin.example.test"])).toBeNull();
      });
    });

    describe("when relying party has not set its allowed origins", () => {
      it("is expected to be_nil", () => {
        expect(origin(null)).toBeNull();
      });
    });
  });

  describe("#allowed_origins=", () => {
    describe("when given a String", () => {
      const allowedOrigins = "https://login.example.test";

      it("throws a warning", () => {
        const stderr = captureStderr(() => new RelyingParty({ allowedOrigins }));
        expect(stderr).toMatch(/Passing a String to `allowed_origins` is deprecated/);
      });

      it("wraps it in an Array", () => {
        const rp = silenceWarnings(() => new RelyingParty({ allowedOrigins }));
        expect(rp.allowedOrigins).toEqual(["https://login.example.test"]);
      });
    });

    describe("when given a Set", () => {
      const allowedOrigins = new Set(["https://login.example.test"]);

      it("throws a warning", () => {
        const stderr = captureStderr(() => new RelyingParty({ allowedOrigins }));
        expect(stderr).toMatch(/Passing a Set to `allowed_origins` is deprecated/);
      });

      it("keeps it as is", () => {
        const rp = silenceWarnings(() => new RelyingParty({ allowedOrigins }));
        expect(rp.allowedOrigins).toBe(allowedOrigins);
      });
    });

    describe("when given an Array", () => {
      const allowedOrigins = ["https://login.example.test"];

      it("does not throw a warning", () => {
        const stderr = captureStderr(() => new RelyingParty({ allowedOrigins }));
        expect(stderr).toBe("");
      });

      it("keeps it as is", () => {
        expect(new RelyingParty({ allowedOrigins }).allowedOrigins).toBe(allowedOrigins);
      });
    });

    describe("when given nil", () => {
      const allowedOrigins = null;

      it("does not throw a warning", () => {
        const stderr = captureStderr(() => new RelyingParty({ allowedOrigins }));
        expect(stderr).toBe("");
      });

      it("keeps it as nil", () => {
        expect(new RelyingParty({ allowedOrigins }).allowedOrigins).toBeNull();
      });
    });

    describe("when set through the global configuration", () => {
      const allowedOrigins = "https://login.example.test";
      const assign = () => {
        configuration().allowedOrigins = allowedOrigins;
      };

      it("throws a warning", () => {
        silenceWarnings(assign);
        const stderr = captureStderr(assign);
        expect(stderr).toMatch(/Passing a String to `allowed_origins` is deprecated/);
      });

      it("wraps it in an Array", () => {
        silenceWarnings(assign);
        expect(configuration().allowedOrigins).toEqual(["https://login.example.test"]);
      });
    });
  });

  describe("#allowed_top_origins=", () => {
    describe("when given a String", () => {
      const allowedTopOrigins = "https://app.example.test";

      it("throws a warning", () => {
        const stderr = captureStderr(() => new RelyingParty({ allowedTopOrigins }));
        expect(stderr).toMatch(/Passing a String to `allowed_top_origins` is deprecated/);
      });

      it("wraps it in an Array", () => {
        const rp = silenceWarnings(() => new RelyingParty({ allowedTopOrigins }));
        expect(rp.allowedTopOrigins).toEqual(["https://app.example.test"]);
      });
    });

    describe("when given an Array", () => {
      const allowedTopOrigins = ["https://app.example.test"];

      it("does not throw a warning", () => {
        const stderr = captureStderr(() => new RelyingParty({ allowedTopOrigins }));
        expect(stderr).toBe("");
      });

      it("keeps it as is", () => {
        expect(new RelyingParty({ allowedTopOrigins }).allowedTopOrigins).toBe(allowedTopOrigins);
      });
    });

    describe("when given nil", () => {
      const allowedTopOrigins = null;

      it("does not throw a warning", () => {
        const stderr = captureStderr(() => new RelyingParty({ allowedTopOrigins }));
        expect(stderr).toBe("");
      });

      it("keeps it as nil", () => {
        expect(new RelyingParty({ allowedTopOrigins }).allowedTopOrigins).toBeNull();
      });
    });

    describe("when set through the global configuration", () => {
      const allowedTopOrigins = "https://app.example.test";
      const assign = () => {
        configuration().allowedTopOrigins = allowedTopOrigins;
      };

      it("throws a warning", () => {
        silenceWarnings(assign);
        const stderr = captureStderr(assign);
        expect(stderr).toMatch(/Passing a String to `allowed_top_origins` is deprecated/);
      });

      it("wraps it in an Array", () => {
        silenceWarnings(assign);
        expect(configuration().allowedTopOrigins).toEqual(["https://app.example.test"]);
      });
    });
  });

  describe("without having any global configuration", () => {
    const setupConsumer = () => {
      const { authenticator, ...rest } = setup();
      const consumerRp = new RelyingParty({
        allowedOrigins: ["https://www.example.test"],
        id: "example.test",
        name: "Consumer Application",
      });
      const consumerFakeClient = new FakeClient("https://www.example.test", { authenticator });
      return { ...rest, consumerRp, consumerFakeClient };
    };

    describe("instance two relying parties and use them for the registration ceremony", () => {
      it("works when both used for the same user and authenticator", () => {
        const { adminRp, adminFakeClient, consumerRp, consumerFakeClient, user } = setupConsumer();
        {
          const options = adminRp.optionsForRegistration({
            user,
            exclude: user.credentials as never,
          });
          const rawCredential = adminFakeClient.create({
            challenge: options.challenge(),
            rpId: adminRp.id,
          });
          const webauthnCredential = adminRp.verifyRegistration(rawCredential, options.challenge());

          expect(webauthnCredential).toBeTruthy();
          expect(webauthnCredential.id).toBeTruthy();
          expect(webauthnCredential.publicKey()).toBeTruthy();
          expect(webauthnCredential.signCount()).toBe(0);
        }

        {
          const options = consumerRp.optionsForRegistration({
            user,
            exclude: user.credentials as never,
          });
          const rawCredential = consumerFakeClient.create({
            challenge: options.challenge(),
            rpId: consumerRp.id,
          });
          const webauthnCredential = consumerRp.verifyRegistration(
            rawCredential,
            options.challenge(),
          );

          expect(webauthnCredential).toBeTruthy();
          expect(webauthnCredential.id).toBeTruthy();
          expect(webauthnCredential.publicKey()).toBeTruthy();
          expect(webauthnCredential.signCount()).toBe(0);
        }
      });

      it("fails if you pass consumer client data to admin relying party", () => {
        const { adminRp, consumerFakeClient, user } = setupConsumer();
        const options = adminRp.optionsForRegistration({ user });
        const rawCredential = consumerFakeClient.create({ challenge: options.challenge() });

        expect(() => adminRp.verifyRegistration(rawCredential, options.challenge())).toThrow(
          OriginVerificationError,
        );
      });
    });

    describe("configuring relying parties and use them for the authentication ceremony", () => {
      const setupCredentials = () => {
        const rest = setupConsumer();
        const { adminRp, adminFakeClient, consumerRp, consumerFakeClient, user } = rest;
        const adminCredential = createCredential({
          client: adminFakeClient,
          relyingParty: adminRp,
        });
        const consumerCredential = createCredential({
          client: consumerFakeClient,
          relyingParty: consumerRp,
        });
        user.credentials.push(
          stored(adminRp, adminCredential),
          stored(consumerRp, consumerCredential),
        );
        return { ...rest, adminCredential, consumerCredential };
      };

      it("works when both used for the same user and authenticator", async () => {
        const {
          adminRp,
          adminFakeClient,
          adminCredential,
          consumerRp,
          consumerFakeClient,
          consumerCredential,
          user,
        } = setupCredentials();

        {
          const options = adminRp.optionsForAuthentication({ allow: ids(user) });

          const rawCredential = adminFakeClient.get({
            challenge: options.challenge(),
            rpId: adminRp.id,
            signCount: 1,
          });

          const [verifiedWebauthnCredential, storedCredential] = await adminRp.verifyAuthentication(
            rawCredential,
            options.challenge(),
            undefined,
            (webauthnCredential) =>
              user.credentials.find((c) => c.webauthnId === webauthnCredential.id)!,
          );

          expect(verifiedWebauthnCredential).toBeTruthy();
          expect(verifiedWebauthnCredential.id).toBeTruthy();
          expect(verifiedWebauthnCredential.signCount()).toBe(1);
          expect(storedCredential.webauthnId).toBe(adminCredential[0]);
        }

        {
          const options = consumerRp.optionsForAuthentication({ allow: ids(user) });

          const rawCredential = consumerFakeClient.get({
            challenge: options.challenge(),
            rpId: consumerRp.id,
            signCount: 1,
          });

          const [verifiedWebauthnCredential, storedCredential] =
            await consumerRp.verifyAuthentication(
              rawCredential,
              options.challenge(),
              undefined,
              (webauthnCredential) =>
                user.credentials.find((c) => c.webauthnId === webauthnCredential.id)!,
            );

          expect(verifiedWebauthnCredential).toBeTruthy();
          expect(verifiedWebauthnCredential.id).toBeTruthy();
          expect(verifiedWebauthnCredential.signCount()).toBe(1);
          expect(storedCredential.webauthnId).toBe(consumerCredential[0]);
        }
      });

      it("fails when you try to authenticate a credential registered for consumer in admin", async () => {
        const { adminRp, adminFakeClient, consumerCredential, user } = setupCredentials();
        const options = adminRp.optionsForAuthentication({ allow: ids(user) });

        const rawCredential = adminFakeClient.get({
          challenge: options.challenge(),
          rpId: adminRp.id,
          signCount: 1,
        });

        await expect(
          adminRp.verifyAuthentication(rawCredential, options.challenge(), undefined, () =>
            user.credentials.find((c) => c.webauthnId === consumerCredential[0])!,
          ),
        ).rejects.toThrow(SignatureVerificationError);
      });
    });
  });

  const setupGlobal = () => {
    const rest = setup();
    configure((config) => {
      config.allowedOrigins = ["https://www.example.com"];
      config.rpName = "Example Consumer page";
    });
    const { relyingParty } = configuration();
    const globalConfigurationClient = new FakeClient(
      (configuration().allowedOrigins as string[])[0],
      { authenticator: rest.authenticator },
    );
    return { ...rest, relyingParty, globalConfigurationClient };
  };

  describe("with a global configuration and a different relying party co-existing", () => {
    describe("when performing a registragion ceremony", () => {
      it("works when both used for the same user and authenticator", () => {
        const { adminRp, adminFakeClient, relyingParty, globalConfigurationClient, user } =
          setupGlobal();
        {
          const options = adminRp.optionsForRegistration({
            user,
            exclude: user.credentials as never,
          });
          const rawCredential = adminFakeClient.create({
            challenge: options.challenge(),
            rpId: adminRp.id,
          });
          const webauthnCredential = adminRp.verifyRegistration(rawCredential, options.challenge());

          expect(webauthnCredential).toBeTruthy();
          expect(webauthnCredential.id).toBeTruthy();
          expect(webauthnCredential.publicKey()).toBeTruthy();
          expect(webauthnCredential.signCount()).toBe(0);
        }

        {
          const options = relyingParty.optionsForRegistration({
            user,
            exclude: user.credentials as never,
          });
          const rawCredential = globalConfigurationClient.create({
            challenge: options.challenge(),
          });
          const webauthnCredential = relyingParty.verifyRegistration(
            rawCredential,
            options.challenge(),
          );

          expect(webauthnCredential).toBeTruthy();
          expect(webauthnCredential.id).toBeTruthy();
          expect(webauthnCredential.publicKey()).toBeTruthy();
          expect(webauthnCredential.signCount()).toBe(0);
        }
      });
    });

    describe("when performing an authentication ceremony", () => {
      it("works when both used for the same user and authenticator", async () => {
        const { adminRp, adminFakeClient, relyingParty, globalConfigurationClient, user } =
          setupGlobal();
        const adminCredential = createCredential({
          client: adminFakeClient,
          relyingParty: adminRp,
        });
        const defaultConfigurationCredential = createCredential({
          client: globalConfigurationClient,
        });
        user.credentials.push(
          stored(adminRp, adminCredential),
          stored(relyingParty, defaultConfigurationCredential),
        );

        {
          const options = adminRp.optionsForAuthentication({ allow: ids(user) });

          const rawCredential = adminFakeClient.get({
            challenge: options.challenge(),
            rpId: adminRp.id,
            signCount: 1,
          });

          const [verifiedWebauthnCredential, storedCredential] = await adminRp.verifyAuthentication(
            rawCredential,
            options.challenge(),
            undefined,
            (webauthnCredential) =>
              user.credentials.find((c) => c.webauthnId === webauthnCredential.id)!,
          );

          expect(verifiedWebauthnCredential).toBeTruthy();
          expect(verifiedWebauthnCredential.id).toBeTruthy();
          expect(verifiedWebauthnCredential.signCount()).toBe(1);
          expect(storedCredential.webauthnId).toBe(adminCredential[0]);
        }

        {
          const options = relyingParty.optionsForAuthentication({ allow: ids(user) });

          const rawCredential = globalConfigurationClient.get({
            challenge: options.challenge(),
            signCount: 1,
          });

          const [verifiedWebauthnCredential, storedCredential] =
            await relyingParty.verifyAuthentication(
              rawCredential,
              options.challenge(),
              undefined,
              (webauthnCredential) =>
                user.credentials.find((c) => c.webauthnId === webauthnCredential.id)!,
            );

          expect(verifiedWebauthnCredential).toBeTruthy();
          expect(verifiedWebauthnCredential.id).toBeTruthy();
          expect(verifiedWebauthnCredential.signCount()).toBe(1);
          expect(storedCredential.webauthnId).toBe(defaultConfigurationCredential[0]);
        }
      });
    });
  });

  describe("with only a global configuration", () => {
    describe("when performing a registragion ceremony", () => {
      it("works well when using the former interface", () => {
        const { globalConfigurationClient, user } = setupGlobal();
        const options = Credential.optionsForCreate({ user, exclude: [] });
        const rawCredential = globalConfigurationClient.create({ challenge: options.challenge() });
        const webauthnCredential = Credential.fromCreate(rawCredential);
        webauthnCredential.verify(options.challenge());

        expect(webauthnCredential).toBeTruthy();
        expect(webauthnCredential.id).toBeTruthy();
        expect(webauthnCredential.publicKey()).toBeTruthy();
        expect(webauthnCredential.signCount()).toBe(0);
      });
    });

    describe("when performing an authentication ceremony", () => {
      it("works well when using the former interface", () => {
        const { relyingParty, globalConfigurationClient, user } = setupGlobal();
        user.credentials.push(
          stored(relyingParty, createCredential({ client: globalConfigurationClient })),
        );
        const options = Credential.optionsForGet({ allow: ids(user) });

        const rawCredential = globalConfigurationClient.get({
          challenge: options.challenge(),
          signCount: 1,
        });

        const webauthnCredential = Credential.fromGet(rawCredential);
        const storedCredential = user.credentials.find(
          (c) => c.webauthnId === webauthnCredential.id,
        )!;
        webauthnCredential.verify(options.challenge(), {
          publicKey: storedCredential.publicKey,
          signCount: storedCredential.signCount,
        });

        expect(webauthnCredential).toBeTruthy();
        expect(webauthnCredential.id).toBeTruthy();
        expect(webauthnCredential.signCount()).toBe(1);
      });
    });
  });
});
