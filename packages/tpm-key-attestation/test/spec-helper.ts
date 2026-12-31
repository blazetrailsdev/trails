import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { TPM } from "../lib/index.js";

export type EC = InstanceType<typeof OpenSSL.PKey.EC>;
export type RSA = InstanceType<typeof OpenSSL.PKey.RSA>;
export type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;
export type Config = Awaited<ReturnType<typeof OpenSSL.Config.parse>>;

export const SECOND = 1000;

export function createRsaKey(): RSA {
  const keyBits = 1024;

  return new OpenSSL.PKey.RSA(keyBits);
}

export function createEccKey(curveId: number = TPM.ECC_NIST_P256): EC {
  return OpenSSL.PKey.EC.generate(TPM.TPublic.CURVE_TPM_TO_OPENSSL[curveId]);
}

export function sanConfig({
  manufacturer = "id:4E544300",
  model = "TPM test model",
  version = "id:42",
} = {}): Promise<Config> {
  return OpenSSL.Config.parse(`
[dir_seq]
seq = EXPLICIT:4,SEQUENCE:dir_seq_seq

[dir_seq_seq]
set = SET:dir_set

[dir_set]
seq.1 = SEQUENCE:dir_seq_1
seq.2 = SEQUENCE:dir_seq_2
seq.3 = SEQUENCE:dir_seq_3

[dir_seq_1]
oid=OID:2.23.133.2.1
str=UTF8:"${manufacturer}"

[dir_seq_2]
oid=OID:2.23.133.2.2
str=UTF8:"${model}"

[dir_seq_3]
oid=OID:2.23.133.2.3
str=UTF8:"${version}"
`);
}

export async function createCertificate(
  key: EC | RSA,
  rootCertificate: Certificate,
  rootKey: EC | RSA,
): Promise<Certificate> {
  const certificate = new OpenSSL.X509.Certificate();
  certificate.version = 2;
  certificate.subject = OpenSSL.X509.Name.parse("");
  certificate.issuer = rootCertificate.subject;
  certificate.notBefore = new Date(Date.now() - SECOND);
  certificate.notAfter = new Date(Date.now() + 60 * SECOND);
  certificate.publicKey = key;

  const extensionFactory = new OpenSSL.X509.ExtensionFactory();
  extensionFactory.config = await sanConfig();

  certificate.extensions = [
    extensionFactory.createExtension("basicConstraints", "CA:FALSE", true),
    extensionFactory.createExtension("extendedKeyUsage", "2.23.133.8.3"),
    extensionFactory.createExtension("subjectAltName", "ASN1:SEQUENCE:dir_seq", true),
  ];

  certificate.sign(rootKey, OpenSSL.Digest.new("SHA256"));

  return certificate;
}

export function createRootCertificate(key: EC | RSA): Certificate {
  const certificate = new OpenSSL.X509.Certificate();
  const commonName = `Root-${Math.floor(Math.random() * 1_000_000)}`;

  certificate.subject = new OpenSSL.X509.Name([["CN", commonName]]);
  certificate.issuer = certificate.subject;
  certificate.publicKey = key;
  certificate.notBefore = new Date(Date.now() - SECOND);
  certificate.notAfter = new Date(Date.now() + 60 * SECOND);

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

export function createIntermediateCertificate(
  key: EC | RSA,
  issuerCertificate: Certificate,
  issuerKey: EC | RSA,
  { extendedKeyUsage = null }: { extendedKeyUsage?: string | null } = {},
): Certificate {
  const certificate = new OpenSSL.X509.Certificate();

  certificate.version = 2;
  certificate.subject = new OpenSSL.X509.Name([
    ["CN", `Intermediate-${Math.floor(Math.random() * 1_000_000)}`],
  ]);
  certificate.issuer = issuerCertificate.subject;
  certificate.publicKey = key;
  certificate.notBefore = new Date(Date.now() - SECOND);
  certificate.notAfter = new Date(Date.now() + 60 * SECOND);

  const extensionFactory = new OpenSSL.X509.ExtensionFactory();

  const extensions = [
    extensionFactory.createExtension("basicConstraints", "CA:TRUE", true),
    extensionFactory.createExtension("keyUsage", "keyCertSign,cRLSign", true),
  ];

  if (extendedKeyUsage) {
    extensions.push(extensionFactory.createExtension("extendedKeyUsage", extendedKeyUsage));
  }

  certificate.extensions = extensions;
  certificate.sign(issuerKey, OpenSSL.Digest.new("SHA256"));

  return certificate;
}
