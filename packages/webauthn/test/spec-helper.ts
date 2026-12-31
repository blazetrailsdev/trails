import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { URI } from "@blazetrails/ruby-compat/uri";
import { setVerbose, verbose } from "@blazetrails/ruby-compat/verbose";
import { afterEach, vi } from "vitest";
import { FakeClient } from "../lib/fake-client.js";
import {
  AuthenticatorAttestationResponse,
  configuration,
  COSE,
  WebAuthn,
  type RelyingParty,
  type RootCertificatesFinder,
} from "../lib/index.js";

export type EC = InstanceType<typeof OpenSSL.PKey.EC>;
export type RSA = InstanceType<typeof OpenSSL.PKey.RSA>;
export type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;
type Extension = InstanceType<typeof OpenSSL.X509.Extension>;

export const SECOND = 1000;

afterEach(() => {
  WebAuthn._configuration = null;
  vi.restoreAllMocks();
});

export const bytes = (data: string): Uint8Array => new TextEncoder().encode(data);

export const raw = (data: string): Uint8Array => data as unknown as Uint8Array;

export function createCredential({
  client = new FakeClient(),
  rpId = null,
  relyingParty = configuration().relyingParty,
}: {
  client?: FakeClient;
  rpId?: string | null;
  relyingParty?: RelyingParty;
} = {}): [string, Uint8Array, number] {
  rpId ??= relyingParty.id ?? URI.parse(client.origin).host;

  const createResult = client.create({ rpId });

  const attestationObject = client.encoding
    ? relyingParty.encoder.decode(createResult["response"]["attestationObject"])
    : raw(createResult["response"]["attestationObject"]);

  const clientDataJson = client.encoding
    ? relyingParty.encoder.decode(createResult["response"]["clientDataJSON"])
    : raw(createResult["response"]["clientDataJSON"]);

  const response = new AuthenticatorAttestationResponse({
    attestationObject,
    clientDataJson,
    relyingParty,
  });

  const credentialPublicKey = response.credential()!.publicKey;

  return [createResult["id"], credentialPublicKey, response.authenticatorData().signCount];
}

export const fakeOrigin = (): string => "http://localhost";

export const fakeTopOrigin = (): string => "http://localhost.org";

export const fakeChallenge = (): Uint8Array => SecureRandom.randomBytes(32);

export function fakeCoseCredentialKey({
  algorithm = -7,
  xCoordinate = null,
  yCoordinate = null,
}: {
  algorithm?: number | null;
  xCoordinate?: Uint8Array | null;
  yCoordinate?: Uint8Array | null;
} = {}): Uint8Array {
  const crvP256 = 1;

  return new COSE.Key.EC2({
    alg: algorithm,
    crv: crvP256,
    x: xCoordinate ?? SecureRandom.randomBytes(32),
    y: yCoordinate ?? SecureRandom.randomBytes(32),
  }).serialize();
}

export function silenceWarnings<T>(block: () => T): T {
  const oldVerbose = verbose();
  setVerbose(null);
  try {
    return block();
  } finally {
    setVerbose(oldVerbose);
  }
}

export class RootCertificateFinder implements RootCertificatesFinder {
  constructor(
    private readonly certificate: Certificate | string | null,
    private readonly returnEmpty: boolean,
  ) {}

  find(): Certificate[] {
    if (this.returnEmpty) {
      return [];
    } else if (this.certificate instanceof OpenSSL.X509.Certificate) {
      return [this.certificate];
    } else {
      const certificatePath = join(import.meta.dirname, "support", "roots", this.certificate!);
      return [new OpenSSL.X509.Certificate(readFileSync(certificatePath))];
    }
  }
}

export function finderFor(
  certificateFile: Certificate | string | null,
  { returnEmpty = false }: { returnEmpty?: boolean } = {},
): RootCertificateFinder {
  return new RootCertificateFinder(certificateFile, returnEmpty);
}

export const createRsaKey = (keyBits = 1024): RSA => new OpenSSL.PKey.RSA(keyBits);

export const createEcKey = (): EC => OpenSSL.PKey.EC.generate("prime256v1");

const X509_V3 = 2;

const random = (): number => Math.floor(Math.random() * 1_000_000);

export function createRootCertificate(
  key: EC | RSA,
  {
    notBefore = new Date(Date.now() - SECOND),
    notAfter = new Date(Date.now() + 60 * SECOND),
  }: { notBefore?: Date; notAfter?: Date } = {},
): Certificate {
  const certificate = new OpenSSL.X509.Certificate();

  certificate.version = X509_V3;
  certificate.subject = OpenSSL.X509.Name.parse(`CN=Root-${random()}`);
  certificate.issuer = certificate.subject;
  certificate.publicKey = key;
  certificate.notBefore = notBefore;
  certificate.notAfter = notAfter;

  const extensionFactory = new OpenSSL.X509.ExtensionFactory();
  extensionFactory.subjectCertificate = certificate;
  extensionFactory.issuerCertificate = certificate;

  certificate.extensions = [
    extensionFactory.createExtension("basicConstraints", "CA:TRUE", true),
    extensionFactory.createExtension("keyUsage", "keyCertSign,cRLSign", true),
  ];

  certificate.sign(key, OpenSSL.Digest.new("SHA256"));

  return certificate;
}

export function issueCertificate(
  caCertificate: Certificate,
  caKey: EC | RSA,
  key: EC | RSA,
  {
    version = X509_V3,
    name = `CN=Cert-${random()}`,
    notBefore = new Date(Date.now() - SECOND),
    notAfter = new Date(Date.now() + 60 * SECOND),
    extensions = null,
  }: {
    version?: number;
    name?: string;
    notBefore?: Date;
    notAfter?: Date;
    extensions?: Extension[] | null;
  } = {},
): Certificate {
  const certificate = new OpenSSL.X509.Certificate();

  certificate.version = version;
  certificate.subject = OpenSSL.X509.Name.parse(name);
  certificate.issuer = caCertificate.subject;
  certificate.notBefore = notBefore;
  certificate.notAfter = notAfter;
  certificate.publicKey = key;

  if (extensions) {
    certificate.extensions = extensions;
  }

  certificate.sign(caKey, OpenSSL.Digest.new("SHA256"));

  return certificate;
}

export function fakeCertificateChainValidationTime(attestationStatement: object, time: Date): void {
  const statement = attestationStatement as {
    attestationRootCertificatesStore(options?: object): { time: Date };
  };
  const original = statement.attestationRootCertificatesStore;
  vi.spyOn(statement, "attestationRootCertificatesStore").mockImplementation((options) => {
    const store = original.call(statement, options);
    store.time = time;
    return store;
  });
}
