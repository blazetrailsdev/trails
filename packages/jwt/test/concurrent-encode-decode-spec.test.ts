import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { describe, expect, it } from "vitest";
import { JWT } from "../lib/jwt.js";

describe("JWT::JWA::Ecdsa", () => {
  describe("used across threads for encoding and decoding", () => {
    it("successfully encodes, decodes, and verifies", async () => {
      const threads = Array.from(
        { length: 10 },
        () =>
          new Thread(() => {
            const publicKeyPem =
              "-----BEGIN PUBLIC KEY-----\nMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEcKuFOqoNEN+TXylz4MVAWREa9yA8\npOF9QgGchnAy6Ad4P7yCpk+R3wCGTDLfNboYqUmbK5Hd9uHszf+EMTi22g==\n-----END PUBLIC KEY-----\n";
            const privateKeyPem =
              "-----BEGIN PRIVATE KEY-----\nMIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgiF/iNuQem/yQyd16\nc9shf2Y9vMycOU7g6W6LTmkyj1ehRANCAARwq4U6qg0Q35NfKXPgxUBZERr3IDyk\n4X1CAZyGcDLoB3g/vIKmT5HfAIZMMt81uhipSZsrkd324ezN/4QxOLba\n-----END PRIVATE KEY-----\n";
            const fullPem = privateKeyPem + publicKeyPem;
            const curve = OpenSSL.PKey.read(fullPem);
            const publicKey = new OpenSSL.PKey.EC(publicKeyPem);

            for (let i = 0; i < 10; i++) {
              const inputPayload = {
                aud: "https://fcm.googleapis.com",
                exp: Math.floor(Date.now() / 1000) + 600,
                sub: "mailto:example@example.com",
              };
              const inputHeader = { typ: "JWT", alg: "ES256" };
              const token = JWT.encode(inputPayload, curve, "ES256", inputHeader);

              const [outputPayload, outputHeader] = JWT.decode(token, publicKey, true, {
                algorithm: "ES256",
                verifyExpiration: true,
              });
              expect(outputPayload).toEqual(inputPayload);
              expect(outputHeader).toEqual(inputHeader);
            }
          }),
      );

      for (const thread of threads) await thread.join();
    }, 120_000);
  });
});
