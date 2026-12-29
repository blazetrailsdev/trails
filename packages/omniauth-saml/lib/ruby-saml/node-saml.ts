import { SAML, ValidateInResponseTo, type Profile, type SamlConfig } from "@node-saml/node-saml";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { rtest } from "@blazetrails/ruby-compat/object";
import { decrypt } from "xml-encryption";
import { SettingError } from "./setting-error.js";
import type { Settings } from "./settings.js";
import type { Certificate, PrivateKey } from "./utils.js";
import { SecurityDocument } from "./xml-security.js";

const UNUSED = "unused";

const ALGORITHMS: Record<string, "sha1" | "sha256" | "sha512"> = {
  [SecurityDocument.RSA_SHA1]: "sha1",
  [SecurityDocument.RSA_SHA256]: "sha256",
  [SecurityDocument.RSA_SHA512]: "sha512",
  [SecurityDocument.SHA1]: "sha1",
  [SecurityDocument.SHA256]: "sha256",
  [SecurityDocument.SHA512]: "sha512",
};

function signingOptions(settings: Settings, signed: unknown): Partial<SamlConfig> {
  const [cert, key] = settings.getSpSigningPair() ?? [null, null];
  if (!rtest(signed) || key == null) return {};

  const { signatureMethod, digestMethod } = settings.security;
  return {
    privateKey: key.toPem(),
    ...(cert == null ? {} : { publicCert: cert.toPem() }),
    signatureAlgorithm: ALGORITHMS[signatureMethod ?? SecurityDocument.RSA_SHA1],
    digestAlgorithm: ALGORITHMS[digestMethod ?? SecurityDocument.SHA1],
  };
}

function outgoingOptions(settings: Settings, uuid: string, signed: unknown): SamlConfig {
  const issuer = settings.spEntityId || settings.assertionConsumerServiceUrl;
  if (!issuer) throw new SettingError("Invalid settings, spEntityId is not set!");

  return {
    issuer,
    callbackUrl: settings.assertionConsumerServiceUrl || UNUSED,
    idpCert: UNUSED,
    generateUniqueId: () => uuid,
    skipRequestCompression: !rtest(settings.compressRequest),
    validateInResponseTo: ValidateInResponseTo.never,
    ...signingOptions(settings, signed),
  };
}

/** @noRailsEquivalent PERMANENT */
export function authnRequestOptions(settings: Settings, uuid: string): SamlConfig {
  const authnContext = settings.authnContext;
  if (!settings.idpSsoServiceUrl) {
    throw new SettingError("Invalid settings, idpSsoServiceUrl is not set!");
  }

  return {
    ...outgoingOptions(settings, uuid, settings.security.authnRequestsSigned),
    entryPoint: settings.idpSsoServiceUrl,
    disableRequestAcsUrl: !settings.assertionConsumerServiceUrl,
    identifierFormat: settings.nameIdentifierFormat,
    passive: rtest(settings.passive),
    forceAuthn: rtest(settings.forceAuthn),
    ...(settings.attributesIndex == null
      ? {}
      : { attributeConsumingServiceIndex: String(settings.attributesIndex) }),
    ...(authnContext == null
      ? { disableRequestedAuthnContext: true }
      : {
          authnContext: Array.isArray(authnContext) ? authnContext : [authnContext],
          racComparison: (settings.authnContextComparison ??
            "exact") as SamlConfig["racComparison"],
        }),
  };
}

function logoutOptions(settings: Settings, uuid: string, url: string | null, signed: unknown) {
  if (!url) throw new SettingError("Invalid settings, idpSloServiceUrl is not set!");

  return {
    ...outgoingOptions(settings, uuid, signed),
    entryPoint: url,
    logoutUrl: url,
  };
}

/** @noRailsEquivalent PERMANENT */
export function logoutRequestOptions(settings: Settings, uuid: string): SamlConfig {
  return logoutOptions(
    settings,
    uuid,
    settings.idpSloServiceUrl,
    settings.security.logoutRequestsSigned,
  );
}

/** @noRailsEquivalent PERMANENT */
export function logoutResponseOptions(settings: Settings, uuid: string): SamlConfig {
  return {
    ...logoutOptions(
      settings,
      uuid,
      settings.idpSloResponseServiceUrl ?? settings.idpSloServiceUrl,
      settings.security.logoutResponsesSigned,
    ),
    skipRequestCompression: false,
  };
}

/** @noRailsEquivalent PERMANENT */
export function responseOptions(
  settings: Settings,
  idpCerts: Certificate[],
  responseSigned: boolean,
  assertionEncrypted: boolean,
): SamlConfig {
  const [decryptionKey] = assertionEncrypted ? settings.getSpDecryptionKeys() : [];
  return {
    issuer: settings.spEntityId || UNUSED,
    callbackUrl: settings.assertionConsumerServiceUrl || UNUSED,
    idpCert: idpCerts.map((cert) => cert.toPem()),
    ...(decryptionKey === undefined ? {} : { decryptionPvk: decryptionKey.toPem() }),
    audience: false,
    acceptedClockSkewMs: -1,
    validateInResponseTo: ValidateInResponseTo.never,
    wantAuthnResponseSigned: responseSigned,
    wantAssertionsSigned: rtest(settings.security.wantAssertionsSigned),
  };
}

class LogoutResponseSaml extends SAML {
  constructor(
    options: SamlConfig,
    private readonly logoutMessage: string,
  ) {
    super(options);
  }

  override _generateLogoutResponse(logoutRequest: Profile, success: boolean): string {
    return super
      ._generateLogoutResponse(logoutRequest, success)
      .replace(
        "</samlp:Status>",
        (close) =>
          `<samlp:StatusMessage>${CGI.escapeHTML(this.logoutMessage)}</samlp:StatusMessage>${close}`,
      );
  }
}

/** @noRailsEquivalent PERMANENT */
export function decryptAssertion(encryptedAssertion: string, key: PrivateKey): Promise<string> {
  return new Promise((resolve, reject) => {
    decrypt(
      encryptedAssertion,
      { key: key.toPem(), warnInsecureAlgorithm: false },
      (error, assertion) => (error ? reject(error) : resolve(assertion)),
    );
  });
}

/** @noRailsEquivalent PERMANENT */
export function nodeSaml(options: SamlConfig, logoutMessage: string | null = null): SAML {
  try {
    return logoutMessage == null
      ? new SAML(options)
      : new LogoutResponseSaml(options, logoutMessage);
  } catch (e) {
    throw new SettingError(`Invalid settings, ${(e as Error).message}`);
  }
}

/** @noRailsEquivalent PERMANENT */
export function splitRelayState(params: Record<string, unknown>): {
  relayState: string;
  additionalParams: Record<string, string>;
  withEmptyRelayState: (url: string) => string;
} {
  const { RelayState, ...rest } = params;
  const additionalParams = Object.fromEntries(
    Object.entries(rest).map(([key, value]) => [key, String(value ?? "")]),
  );
  return {
    relayState: RelayState == null ? "" : String(RelayState),
    additionalParams,
    withEmptyRelayState: (url) =>
      RelayState === "" && !new URL(url).searchParams.has("Signature") ? `${url}&RelayState=` : url,
  };
}
