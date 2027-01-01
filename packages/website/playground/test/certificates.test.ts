import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KeyAttestation } from "@blazetrails/tpm-key-attestation";
import { Statement } from "@blazetrails/android-key-attestation";
import { SEAT_FRAMEWORK_FILE } from "@blazetrails/browser-runtime/package-names.ts";
import { VirtualFs } from "@blazetrails/browser-runtime/vfs.ts";
import { tabCertificates } from "@blazetrails/browser-runtime/vite";
import { Base64UrlEncoder } from "@blazetrails/webauthn/encoders.js";
import { seeds } from "../../../webauthn/test/support/seeds.ts";

const packages = fileURLToPath(new URL("../../../", import.meta.url));
const der = (certificates: readonly { toDer(): Uint8Array }[]) =>
  certificates.map((certificate) => Buffer.from(certificate.toDer()).toString("base64")).sort();

describe("the attestation root certificates in a tab", () => {
  const vfs = new VirtualFs();
  let server: ViteDevServer;
  let fs: typeof import("@blazetrails/ruby-compat/fs-adapter");
  let before: string | undefined;
  const load = <T>(file: string) => server.ssrLoadModule(packages + file) as Promise<T>;

  beforeAll(async () => {
    Object.assign(globalThis, {
      [SEAT_FRAMEWORK_FILE]: (name: string, data: Uint8Array) => vfs.write(name, data, false),
    });
    server = await createServer({
      configFile: false,
      root: `${packages}webauthn`,
      logLevel: "error",
      appType: "custom",
      server: { middlewareMode: true, ws: false, watch: null },
      plugins: [tabCertificates()],
      ssr: { noExternal: [/^@blazetrails\//] },
    });
    fs = await load("ruby-compat/dist/fs-adapter.js");
    await load("webauthn/dist/index.js");
    before = fs.fsAdapterConfig.adapter ?? undefined;
    fs.registerFsAdapter("browser", vfs.adapter(), path.posix as never);
    fs.fsAdapterConfig.adapter = "browser";
  }, 60_000);

  afterAll(async () => {
    fs.fsAdapterConfig.adapter = before as never;
    Reflect.deleteProperty(globalThis, SEAT_FRAMEWORK_FILE);
    await server.close();
  });

  const tab = {
    tpm: () => load<{ KeyAttestation: typeof KeyAttestation }>("tpm-key-attestation/dist/index.js"),
    android: () => load<{ Statement: typeof Statement }>("android-key-attestation/dist/index.js"),
    webauthn: () => load<typeof import("@blazetrails/webauthn")>("webauthn/dist/index.js"),
  };

  const register = async (seed: typeof seeds.tpm | typeof seeds.androidKeyDirect) => {
    const { AuthenticatorAttestationResponse, RelyingParty } = await tab.webauthn();
    const { attestationObject, clientDataJson } = {
      clientDataJson: "",
      ...seed.authenticatorAttestationResponse,
    };
    const response = new AuthenticatorAttestationResponse({
      attestationObject: Base64UrlEncoder.decode(attestationObject),
      clientDataJson: Base64UrlEncoder.decode(clientDataJson),
      relyingParty: new RelyingParty({
        allowedOrigins: [seed.origin],
        name: "Playground",
        algorithms: ["ES256", "RS256", "RS1"],
        verifyAttestationStatement: true,
      }),
    } as never);
    return () => response.verify(Base64UrlEncoder.decode(seed.credentialCreationOptions.challenge));
  };

  it("are the ones each package holds on Node", async () => {
    const seated = (await tab.tpm()).KeyAttestation.TRUSTED_CERTIFICATES;
    expect(seated).toHaveLength(25);
    expect(der(seated)).toEqual(der(KeyAttestation.TRUSTED_CERTIFICATES));
    expect(der((await tab.android()).Statement.GOOGLE_ROOT_CERTIFICATES)).toEqual(
      der(Statement.GOOGLE_ROOT_CERTIFICATES),
    );
  });

  it("verify a tpm statement", async () => {
    expect(await register(seeds.tpm)).not.toThrow();
  });

  it("verify an android-key statement, and refuse one from another root", async () => {
    const { Statement } = await tab.android();
    const { OpenSSL } = await load<typeof import("@blazetrails/ruby-compat/openssl")>(
      "ruby-compat/dist/openssl.js",
    );
    const pem = await readFile(
      new URL("fixtures/android-key-attestation.pem", import.meta.url),
      "utf8",
    );
    const chain = pem.match(/-----BEGIN[^]+?-----END CERTIFICATE-----/g)!;
    const statement = new Statement(...chain.map((text) => new OpenSSL.X509.Certificate(text)));
    expect(statement.attestationSecurityLevel()).toBe("trustedEnvironment");
    expect(statement.verifyCertificateChain({ time: new Date(Date.UTC(2020, 0, 1)) })).toBe(true);
    const { AttestationStatementVerificationError } = await tab.webauthn();
    expect(await register(seeds.androidKeyDirect)).toThrow(AttestationStatementVerificationError);
  });

  it("are read from the package's own file", async () => {
    const pem = "google-hardware-attestation-root.pem";
    expect(vfs.readText(`/node_modules/@blazetrails/android-key-attestation/dist/${pem}`)).toBe(
      await readFile(`${packages}android-key-attestation/lib/${pem}`, "utf8"),
    );
  });
});
