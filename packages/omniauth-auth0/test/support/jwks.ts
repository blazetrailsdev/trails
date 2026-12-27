import { JWT } from "@blazetrails/jwt";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { vi } from "vitest";

export type RSA = InstanceType<typeof OpenSSL.PKey.RSA>;

export const validJwksKid = "NkJCQzIyQzRBMEU4NjhGNUU4MzU4RkY0M0ZDQzkwOUQ0Q0VGNUMwQg";

export function makeCert(privateKey: RSA): InstanceType<typeof OpenSSL.X509.Certificate> {
  const cert = new OpenSSL.X509.Certificate();
  cert.issuer = OpenSSL.X509.Name.parse("/C=BE/O=Auth0/OU=Auth0/CN=Auth0");
  cert.subject = cert.issuer;
  cert.notBefore = new Date();
  cert.notAfter = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  cert.publicKey = privateKey.publicKey;
  cert.serial = 0x0;
  cert.version = 2;

  cert.addExtension(
    new OpenSSL.X509.ExtensionFactory().createExtension("basicConstraints", "CA:TRUE", true),
  );

  return cert.sign(privateKey, OpenSSL.Digest.SHA1);
}

export function makeJwks(privateKey: RSA, kid: string = validJwksKid): object {
  return { keys: [{ kid, x5c: [Base64.encode64(makeCert(privateKey).toDer())] }] };
}

export function makeRs256Token(payload: object, privateKey: RSA, kid = validJwksKid): string {
  return JWT.encode(payload, privateKey, "RS256", { kid });
}

export function stubJwks(responses: Record<string, string | object>): void {
  vi.spyOn(HTTP, "get").mockImplementation(async (uri) => {
    if (!Object.hasOwn(responses, String(uri))) {
      throw new Error(`Real HTTP connections are disabled: ${String(uri)}`);
    }
    const body = responses[String(uri)];
    return new TextEncoder().encode(typeof body === "string" ? body : JSON.stringify(body));
  });
}
