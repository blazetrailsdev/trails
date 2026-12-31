import { WebAuthn } from "./namespaces.js";
import { RelyingParty, type RelyingPartyOptions } from "./relying-party.js";

export function configuration(): Configuration {
  return (WebAuthn._configuration ??= new Configuration());
}

export function configure<T>(block: (configuration: Configuration) => T): T {
  return block(configuration());
}

export class Configuration {
  readonly relyingParty: RelyingParty;

  constructor() {
    this.relyingParty = new RelyingParty();
  }

  get rpName(): string | null {
    return this.relyingParty.name;
  }

  set rpName(name: string | null) {
    this.relyingParty.name = name;
  }

  get rpId(): string | null {
    return this.relyingParty.id;
  }

  set rpId(id: string | null) {
    this.relyingParty.id = id;
  }

  get algorithms(): RelyingParty["algorithms"] {
    return this.relyingParty.algorithms;
  }

  set algorithms(value: RelyingParty["algorithms"]) {
    this.relyingParty.algorithms = value;
  }

  get encoding(): RelyingParty["encoding"] {
    return this.relyingParty.encoding;
  }

  set encoding(value: RelyingParty["encoding"]) {
    this.relyingParty.encoding = value;
  }

  get origin(): RelyingParty["origin"] {
    return this.relyingParty.origin;
  }

  set origin(value: RelyingParty["origin"]) {
    this.relyingParty.origin = value;
  }

  get allowedOrigins(): RelyingParty["allowedOrigins"] {
    return this.relyingParty.allowedOrigins;
  }

  set allowedOrigins(value: RelyingPartyOptions["allowedOrigins"]) {
    this.relyingParty.allowedOrigins = value;
  }

  get allowedTopOrigins(): RelyingParty["allowedTopOrigins"] {
    return this.relyingParty.allowedTopOrigins;
  }

  set allowedTopOrigins(value: RelyingPartyOptions["allowedTopOrigins"]) {
    this.relyingParty.allowedTopOrigins = value;
  }

  get verifyAttestationStatement(): RelyingParty["verifyAttestationStatement"] {
    return this.relyingParty.verifyAttestationStatement;
  }

  set verifyAttestationStatement(value: RelyingParty["verifyAttestationStatement"]) {
    this.relyingParty.verifyAttestationStatement = value;
  }

  get verifyCrossOrigin(): RelyingParty["verifyCrossOrigin"] {
    return this.relyingParty.verifyCrossOrigin;
  }

  set verifyCrossOrigin(value: RelyingParty["verifyCrossOrigin"]) {
    this.relyingParty.verifyCrossOrigin = value;
  }

  get credentialOptionsTimeout(): RelyingParty["credentialOptionsTimeout"] {
    return this.relyingParty.credentialOptionsTimeout;
  }

  set credentialOptionsTimeout(value: RelyingParty["credentialOptionsTimeout"]) {
    this.relyingParty.credentialOptionsTimeout = value;
  }

  get silentAuthentication(): RelyingParty["silentAuthentication"] {
    return this.relyingParty.silentAuthentication;
  }

  set silentAuthentication(value: RelyingParty["silentAuthentication"]) {
    this.relyingParty.silentAuthentication = value;
  }

  get acceptableAttestationTypes(): RelyingParty["acceptableAttestationTypes"] {
    return this.relyingParty.acceptableAttestationTypes;
  }

  set acceptableAttestationTypes(value: RelyingParty["acceptableAttestationTypes"]) {
    this.relyingParty.acceptableAttestationTypes = value;
  }

  get attestationRootCertificatesFinders(): RelyingParty["attestationRootCertificatesFinders"] {
    return this.relyingParty.attestationRootCertificatesFinders;
  }

  set attestationRootCertificatesFinders(
    value: RelyingPartyOptions["attestationRootCertificatesFinders"] & {},
  ) {
    this.relyingParty.attestationRootCertificatesFinders = value;
  }

  get encoder(): RelyingParty["encoder"] {
    return this.relyingParty.encoder;
  }

  set encoder(value: RelyingParty["encoder"]) {
    (this.relyingParty as { encoder: RelyingParty["encoder"] }).encoder = value;
  }

  get legacyU2fAppid(): RelyingParty["legacyU2fAppid"] {
    return this.relyingParty.legacyU2fAppid;
  }

  set legacyU2fAppid(value: RelyingParty["legacyU2fAppid"]) {
    this.relyingParty.legacyU2fAppid = value;
  }
}

WebAuthn.Configuration = Configuration;
WebAuthn.configuration = configuration;
WebAuthn.configure = configure;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Configuration, null, "WebAuthn::Configuration"]]);
