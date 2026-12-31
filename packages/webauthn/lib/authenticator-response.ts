import { constSet } from "@blazetrails/ruby-compat/include";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { URI } from "@blazetrails/ruby-compat/uri";
import { AuthenticatorDataFormatError, type AuthenticatorData } from "./authenticator-data.js";
import { ClientData } from "./client-data.js";
import { Error } from "./error.js";
import { WebAuthn } from "./namespaces.js";
import type { Origins, RelyingParty } from "./relying-party.js";

export const TYPES = Object.freeze({ create: "webauthn.create", get: "webauthn.get" } as const);

export class VerificationError extends Error {}

export class AuthenticatorDataVerificationError extends VerificationError {}
export class BackupFlagsVerificationError extends VerificationError {}
export class ChallengeVerificationError extends VerificationError {}
export class OriginVerificationError extends VerificationError {}
export class RpIdVerificationError extends VerificationError {}
export class TopOriginVerificationError extends VerificationError {}
export class TypeVerificationError extends VerificationError {}
export class UserPresenceVerificationError extends VerificationError {}
export class UserVerifiedVerificationError extends VerificationError {}

export interface AuthenticatorResponseArguments {
  clientDataJson: Uint8Array | null;
  relyingParty?: RelyingParty;
}

export interface VerifyOptions {
  userPresence?: boolean | null;
  userVerification?: boolean | null;
  rpId?: string | null;
}

export abstract class AuthenticatorResponse {
  /** @internal */
  protected readonly clientDataJson: Uint8Array | null;
  /** @internal */
  protected readonly relyingParty: RelyingParty;
  private _clientData?: ClientData;

  constructor({
    clientDataJson,
    relyingParty = WebAuthn.configuration().relyingParty,
  }: AuthenticatorResponseArguments) {
    this.clientDataJson = clientDataJson;
    this.relyingParty = relyingParty;
  }

  /** @noRailsEquivalent PERMANENT */
  abstract authenticatorData(): AuthenticatorData;

  verify(
    expectedChallenge: Uint8Array | string,
    expectedOrigin: Origins | null = null,
    { userPresence = null, userVerification = null, rpId = null }: VerifyOptions = {},
  ): true {
    expectedOrigin ??= this.relyingParty.allowedOrigins;
    if (expectedOrigin == null) throw new RuntimeError("Unspecified expected origin");

    rpId ??= this.relyingParty.id;

    this.verifyItem("type");
    this.verifyItem("challenge", expectedChallenge);
    this.verifyItem("origin", expectedOrigin);
    if (this.isNeedsTopOriginVerification()) this.verifyItem("topOrigin");
    this.verifyItem("authenticatorData");

    this.verifyItem("rpId", rpId ?? this.rpIdFromOrigin(expectedOrigin));

    if ((userPresence == null && !this.relyingParty.silentAuthentication) || userPresence) {
      this.verifyItem("userPresence");
    }

    if (userVerification) {
      this.verifyItem("userVerified");
    }

    this.verifyItem("backupFlags");

    return true;
  }

  isValid(...args: Parameters<this["verify"]>): boolean {
    try {
      return (this.verify as (...args: unknown[]) => true)(...args);
    } catch (e) {
      if (e instanceof VerificationError) return false;
      throw e;
    }
  }

  clientData(): ClientData {
    return (this._clientData ??= new ClientData(this.clientDataJson));
  }

  /** @internal */
  protected verifyItem(item: string, ...args: unknown[]): true {
    const camelizedItem = item.slice(0, 1).toUpperCase() + item.slice(1);
    const method = Reflect.get(this, `isValid${camelizedItem}`) as (...args: unknown[]) => unknown;
    const valid = method.apply(this, args);
    if (valid != null && valid !== false) {
      return true;
    } else {
      const errorConstName = `WebAuthn::${camelizedItem}VerificationError`;
      throw new (constGet(Object, errorConstName) as typeof VerificationError)();
    }
  }

  /** @internal */
  protected isValidType(): boolean {
    return this.clientData().type() === this.type();
  }

  /** @internal */
  protected isValidTopOrigin(): boolean {
    const crossOrigin = this.clientData().crossOrigin();
    if (crossOrigin == null || crossOrigin === false) return false;

    const { allowedTopOrigins } = this.relyingParty;
    return (
      allowedTopOrigins != null &&
      [...allowedTopOrigins].includes(this.clientData().topOrigin() as string)
    );
  }

  /** @internal */
  protected isValidChallenge(expectedChallenge: Uint8Array | string): boolean {
    return OpenSSL.secureCompare(this.clientData().challenge(), expectedChallenge);
  }

  /** @internal */
  protected isValidOrigin(expectedOrigin: Origins | null): boolean {
    if (expectedOrigin == null || typeof expectedOrigin === "string") return false;

    return [...expectedOrigin].includes(this.clientData().origin()!);
  }

  /** @internal */
  protected isValidRpId(rpId: string | null): boolean {
    if (rpId == null) return false;

    return rbEqual(OpenSSL.Digest.SHA256.digest(rpId), this.authenticatorData().rpIdHash);
  }

  /** @internal */
  protected isValidAuthenticatorData(): boolean {
    try {
      return this.authenticatorData().isValid();
    } catch (e) {
      if (e instanceof AuthenticatorDataFormatError) return false;
      throw e;
    }
  }

  /** @internal */
  protected isValidUserPresence(): boolean {
    return this.authenticatorData().isUserFlagged();
  }

  /** @internal */
  protected isValidUserVerified(): boolean {
    return this.authenticatorData().isUserVerified();
  }

  /** @internal */
  protected isValidBackupFlags(): boolean {
    return (
      this.authenticatorData().isCredentialBackupEligible() ||
      !this.authenticatorData().isCredentialBackedUp()
    );
  }

  /** @internal */
  protected rpIdFromOrigin(expectedOrigin: Origins): string | null {
    const origins = [...expectedOrigin];
    return origins.length === 1 ? URI.parse(origins[0]).host : null;
  }

  /** @internal */
  protected type(): string {
    throw new NotImplementedError("Please define #type method in subclass");
  }

  /** @internal */
  protected isNeedsTopOriginVerification(): boolean {
    const crossOrigin = this.clientData().crossOrigin();
    const topOrigin = this.clientData().topOrigin();

    return (
      this.relyingParty.verifyCrossOrigin &&
      ((crossOrigin != null && crossOrigin !== false) || (topOrigin != null && topOrigin !== false))
    );
  }
}

constSet(WebAuthn, "TYPES", TYPES);
WebAuthn.VerificationError = VerificationError;
WebAuthn.AuthenticatorResponse = AuthenticatorResponse;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => AuthenticatorDataVerificationError, null, "WebAuthn::AuthenticatorDataVerificationError"],
  [() => AuthenticatorResponse, null, "WebAuthn::AuthenticatorResponse"],
  [() => BackupFlagsVerificationError, null, "WebAuthn::BackupFlagsVerificationError"],
  [() => ChallengeVerificationError, null, "WebAuthn::ChallengeVerificationError"],
  [() => OriginVerificationError, null, "WebAuthn::OriginVerificationError"],
  [() => RpIdVerificationError, null, "WebAuthn::RpIdVerificationError"],
  [() => TopOriginVerificationError, null, "WebAuthn::TopOriginVerificationError"],
  [() => TypeVerificationError, null, "WebAuthn::TypeVerificationError"],
  [() => UserPresenceVerificationError, null, "WebAuthn::UserPresenceVerificationError"],
  [() => UserVerifiedVerificationError, null, "WebAuthn::UserVerifiedVerificationError"],
  [() => VerificationError, null, "WebAuthn::VerificationError"],
]);
