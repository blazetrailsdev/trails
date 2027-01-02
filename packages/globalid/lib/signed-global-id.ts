import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { currentTimeInstant, type Duration } from "@blazetrails/activesupport";
import { InvalidSignature, MessageVerifier } from "@blazetrails/activesupport/message-verifier";
import { GID } from "./uri/gid.js";
import { GlobalID, type GlobalIDModel, type GlobalIDOptions } from "./global-id.js";

export type { GlobalIDModel };

const DEFAULT_PURPOSE = "default";

/** @internal */
let _nextObjectId = 0;

export interface SignedGlobalIDOptions extends GlobalIDOptions {
  for?: string | null;
  expiresIn?: Duration | null;
  expiresAt?: Temporal.Instant | null;
  verifier?: MessageVerifier;
  [key: string]: unknown;
}

export interface ParseOptions extends GlobalIDOptions {
  for?: string | null;
  verifier?: MessageVerifier;
}

export class ExpiredMessage extends Error {}

/** @internal */
interface SgidPayload {
  gid: string;
  purpose: string | null;
  expires_at: string | null;
}

export class SignedGlobalID extends GlobalID {
  declare private static _verifier: MessageVerifier | undefined;
  declare private static _expiresIn: Duration | null | undefined;

  readonly purpose: string | null;
  readonly expiresAt: Temporal.Instant | undefined;

  private readonly verifier: MessageVerifier;
  private _cached: string | undefined;
  private readonly _objectId: string;

  constructor(gid: string | GID, options: SignedGlobalIDOptions = {}) {
    super(gid, options);
    this.verifier = (this.constructor as typeof SignedGlobalID).pickVerifier(options);
    this.purpose = (this.constructor as typeof SignedGlobalID).pickPurpose(options);
    this.expiresAt = this.pickExpiration(options);
    this._objectId = (_nextObjectId++).toString(16).padStart(12, "0");
  }

  static parse(sgid: string | GlobalID, options: ParseOptions = {}): SignedGlobalID | null {
    return super.parse(this.verify(String(sgid), options), options) as SignedGlobalID | null;
  }

  static get verifier(): MessageVerifier | undefined {
    return Object.hasOwn(this, "_verifier") ? this._verifier : undefined;
  }
  static set verifier(v: MessageVerifier | undefined) {
    this._verifier = v;
  }

  static get expiresIn(): Duration | null | undefined {
    return Object.hasOwn(this, "_expiresIn") ? this._expiresIn : undefined;
  }
  static set expiresIn(v: Duration | null | undefined) {
    this._expiresIn = v;
  }

  static pickVerifier(options: { verifier?: MessageVerifier }): MessageVerifier {
    return fetch(
      options,
      "verifier",
      block(() => {
        if (this.verifier) return this.verifier;
        throw new ArgumentError(
          "Pass a `verifier:` option with an `ActiveSupport::MessageVerifier` instance, or set a default SignedGlobalID.verifier.",
        );
      }),
    );
  }

  static pickPurpose(options: { for?: string | null }): string | null {
    return options.for !== undefined ? options.for : DEFAULT_PURPOSE;
  }

  /** @internal */
  static verify(sgid: string, options: ParseOptions): string | null {
    return (
      this.verifyWithVerifierValidatedMetadata(sgid, options) ??
      this.verifyWithLegacySelfValidatedMetadata(sgid, options)
    );
  }

  /** @internal */
  static verifyWithVerifierValidatedMetadata(sgid: string, options: ParseOptions): string | null {
    try {
      return this.pickVerifier(options).verify(sgid, {
        purpose: this.pickPurpose(options),
      }) as string | null;
    } catch (error) {
      if (error instanceof InvalidSignature) return null;
      throw error;
    }
  }

  /** @internal */
  static verifyWithLegacySelfValidatedMetadata(sgid: string, options: ParseOptions): string | null {
    try {
      const metadata = this.pickVerifier(options).verify(sgid) as SgidPayload;

      this.raiseIfExpired(metadata.expires_at);

      const purpose = this.pickPurpose(options);
      if (
        (purpose == null ? null : String(purpose)) ===
        (metadata.purpose == null ? null : String(metadata.purpose))
      ) {
        return metadata.gid;
      }
      return null;
    } catch (error) {
      if (error instanceof InvalidSignature || error instanceof ExpiredMessage) return null;
      throw error;
    }
  }

  /** @internal */
  static raiseIfExpired(expiresAt: string | null | undefined): void {
    if (expiresAt == null) return;
    const instant = Temporal.Instant.from(expiresAt);
    if (Temporal.Instant.compare(currentTimeInstant(), instant) <= 0) return;
    throw new ExpiredMessage("This signed global id has expired.");
  }

  toString(): string {
    if (this._cached) return this._cached;
    this._cached = this.verifier.generate(this.uri.toString(), {
      purpose: this.purpose,
      expiresAt: this.expiresAt,
    });
    return this._cached;
  }

  toParam(): string {
    return this.toString();
  }

  equals(other: SignedGlobalID): boolean {
    return other != null && this.uri.equals(other.uri) && this.purpose === other.purpose;
  }

  inspect(): string {
    return `#<SignedGlobalID:0x${this._objectId}>`;
  }

  /** @internal */
  private pickExpiration(
    options: Pick<SignedGlobalIDOptions, "expiresAt" | "expiresIn">,
  ): Temporal.Instant | undefined {
    if (options.expiresAt !== undefined) return options.expiresAt ?? undefined;

    const expiresIn =
      options.expiresIn !== undefined
        ? options.expiresIn
        : (this.constructor as typeof SignedGlobalID).expiresIn;
    if (expiresIn != null) return expiresIn.fromNow().toTime().toZonedDateTime().toInstant();
    return undefined;
  }
}

TopLevel.SignedGlobalID = SignedGlobalID;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    SignedGlobalID?: typeof SignedGlobalID;
  }
}
