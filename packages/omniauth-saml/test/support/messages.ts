import { readFileSync } from "node:fs";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SignedXml } from "xml-crypto";
import { encrypt } from "xml-encryption";

export const ACS_URL = "https://sp.example.com/auth/saml/callback";
export const SP_ENTITY_ID = "https://sp.example.com/metadata";
export const IDP_ENTITY_ID = "https://idp.example.com/metadata";
export const NAME_ID = "user@example.com";

type RSA = InstanceType<typeof OpenSSL.PKey.RSA>;
type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;

export interface KeyPair {
  key: RSA;
  cert: Certificate;
}

export function keyPair(
  notAfter = Date.now() + 3_600_000,
  key = OpenSSL.PKey.RSA.generate(2048),
): KeyPair {
  const cert = new OpenSSL.X509.Certificate();
  const name = OpenSSL.X509.Name.parse("/CN=omniauth-saml");
  cert.version = 2;
  cert.serial = 1;
  cert.subject = name;
  cert.issuer = name;
  cert.publicKey = key.publicKey;
  cert.notBefore = new Date(Math.min(Date.now(), notAfter) - 3_600_000);
  cert.notAfter = new Date(notAfter);
  cert.sign(key, OpenSSL.Digest.SHA256);
  return { key, cert };
}

export const IDP = keyPair();
export const OTHER = keyPair();
export const EXPIRED = keyPair(Date.now() - 86_400_000);
export const SP = keyPair();

export const at = (seconds: number): string => new Date(Date.now() + seconds * 1000).toISOString();

export interface AssertionParts {
  id?: string;
  issuer?: string;
  subject?: string;
  nameId?: string;
  confirmations?: string;
  confirmationData?: string;
  method?: string;
  conditions?: string;
  conditionTimes?: string;
  audience?: string;
  authnStatement?: string;
  sessionTimes?: string;
  attributes?: string;
}

export function confirmation({
  method = "urn:oasis:names:tc:SAML:2.0:cm:bearer",
  data = `NotOnOrAfter="${at(300)}" Recipient="${ACS_URL}" InResponseTo="_request"`,
} = {}): string {
  return `<saml:SubjectConfirmation Method="${method}"><saml:SubjectConfirmationData ${data}/></saml:SubjectConfirmation>`;
}

export const attribute = (name: string, ...values: string[]): string =>
  `<saml:Attribute Name="${name}">${values.join("")}</saml:Attribute>`;

export const value = (text: string, attributes = ""): string =>
  `<saml:AttributeValue${attributes}>${text}</saml:AttributeValue>`;

export function assertion(parts: AssertionParts = {}): string {
  const {
    id = "_assertion",
    issuer = `<saml:Issuer>${IDP_ENTITY_ID}</saml:Issuer>`,
    nameId = `<saml:NameID>${NAME_ID}</saml:NameID>`,
    confirmations = confirmation(),
    subject = `<saml:Subject>${nameId}${confirmations}</saml:Subject>`,
    audience = `<saml:AudienceRestriction><saml:Audience>${SP_ENTITY_ID}</saml:Audience></saml:AudienceRestriction>`,
    conditionTimes = `NotBefore="${at(-300)}" NotOnOrAfter="${at(300)}"`,
    conditions = `<saml:Conditions ${conditionTimes}>${audience}</saml:Conditions>`,
    sessionTimes = `SessionNotOnOrAfter="${at(300)}"`,
    authnStatement = `<saml:AuthnStatement AuthnInstant="${at(-10)}" ${sessionTimes} SessionIndex="_session"><saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:Password</saml:AuthnContextClassRef></saml:AuthnContext></saml:AuthnStatement>`,
    attributes = `<saml:AttributeStatement>${attribute("email", value(NAME_ID))}</saml:AttributeStatement>`,
  } = parts;
  return `<saml:Assertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xs="http://www.w3.org/2001/XMLSchema" ID="${id}" Version="2.0" IssueInstant="${at(-10)}">${issuer}${subject}${conditions}${authnStatement}${attributes}</saml:Assertion>`;
}

export interface ResponseParts {
  attributes?: string;
  destination?: string;
  inResponseTo?: string;
  issuer?: string;
  status?: string;
  body?: string;
}

export function response(parts: ResponseParts = {}): string {
  const {
    attributes = 'ID="_response" Version="2.0"',
    destination = ` Destination="${ACS_URL}"`,
    inResponseTo = "_request",
    issuer = `<saml:Issuer>${IDP_ENTITY_ID}</saml:Issuer>`,
    status = '<samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>',
    body = assertion(),
  } = parts;
  return `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ${attributes} IssueInstant="${at(-10)}"${destination} InResponseTo="${inResponseTo}">${issuer}${status}${body}</samlp:Response>`;
}

export function sign(
  xml: string,
  element: "Response" | "Assertion" | "Attribute" = "Assertion",
  { key, cert }: KeyPair = IDP,
  { embedCert = true, bits = 256 } = {},
): string {
  const more = bits === 1 ? "http://www.w3.org/2000/09/xmldsig#" : "http://www.w3.org/2001/04/";
  const signature = new SignedXml({
    privateKey: key.toPem(),
    ...(embedCert ? { publicCert: cert.toPem() } : {}),
    canonicalizationAlgorithm: "http://www.w3.org/2001/10/xml-exc-c14n#",
    signatureAlgorithm: bits === 1 ? `${more}rsa-sha1` : `${more}xmldsig-more#rsa-sha${bits}`,
  });
  const path = `//*[local-name(.)='${element}']`;
  signature.addReference({
    xpath: path,
    transforms: [
      "http://www.w3.org/2000/09/xmldsig#enveloped-signature",
      "http://www.w3.org/2001/10/xml-exc-c14n#",
    ],
    digestAlgorithm: bits === 1 ? `${more}sha1` : `${more}xmlenc#sha${bits}`,
  });
  signature.computeSignature(xml, {
    prefix: "ds",
    location: { reference: `${path}/*[local-name(.)='Issuer'][1]`, action: "after" },
  });
  return signature.getSignedXml();
}

export async function encryptElement(
  element: "EncryptedAssertion" | "EncryptedID" | "EncryptedAttribute",
  xml: string,
  { key, cert }: KeyPair = SP,
  algorithm = "http://www.w3.org/2009/xmlenc11#aes256-gcm",
  keyAlgorithm = "http://www.w3.org/2001/04/xmlenc#rsa-oaep-mgf1p",
): Promise<string> {
  const encrypted = await new Promise<string>((resolve, reject) =>
    encrypt(
      xml,
      {
        rsa_pub: key.publicKey.toPem(),
        pem: cert.toPem(),
        encryptionAlgorithm: algorithm,
        keyEncryptionAlgorithm: keyAlgorithm,
        warnInsecureAlgorithm: false,
      } as Parameters<typeof encrypt>[1],
      (error, result) => (error ? reject(error) : resolve(result)),
    ),
  );
  return `<saml:${element} xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">${encrypted}</saml:${element}>`;
}

export const encryptAssertion = (
  xml: string,
  ...args: [pair?: KeyPair, algorithm?: string, keyAlgorithm?: string]
): Promise<string> => encryptElement("EncryptedAssertion", xml, ...args);

export const encode = (xml: string): string => Base64.strictEncode64(xml);

export const rubySaml = (file: string): string =>
  readFileSync(new URL(`./ruby-saml/${file}`, import.meta.url), "utf8");

export const fingerprint = ({ cert }: KeyPair, digest = OpenSSL.Digest.SHA1): string =>
  digest.hexdigest(cert.toDer()).toUpperCase().match(/../g)!.join(":");
