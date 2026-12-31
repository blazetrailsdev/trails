import { include, type Included } from "@blazetrails/ruby-compat/include";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import type { Encoder } from "../encoder.js";
import { JSONSerializer } from "../json-serializer.js";
import { WebAuthn } from "../namespaces.js";
import type { RelyingParty } from "../relying-party.js";

export interface PublicKeyDescriptor {
  type: string;
  id: string;
}

export interface OptionsArguments {
  timeout?: number | null;
  extensions?: Record<string, unknown> | Map<unknown, unknown> | null;
  hints?: string[] | null;
  relyingParty?: RelyingParty;
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include JSONSerializer`; the class/interface merge is how it surfaces on the type side. */
export interface Options extends Included<typeof JSONSerializer> {}

export class Options {
  static readonly CHALLENGE_LENGTH = 32;

  readonly timeout: number;
  readonly extensions: Record<string, unknown>;
  readonly hints: string[] | null;
  readonly relyingParty: RelyingParty;
  private _rawChallenge?: Uint8Array;

  constructor({
    timeout = null,
    extensions = null,
    hints = null,
    relyingParty = WebAuthn.configuration().relyingParty,
  }: OptionsArguments = {}) {
    this.relyingParty = relyingParty;
    this.timeout = timeout ?? this.defaultTimeout();
    this.extensions = {
      ...this.defaultExtensions(),
      ...(extensions instanceof Map
        ? Object.fromEntries(Array.from(extensions, ([key, value]) => [rbObjAsString(key), value]))
        : extensions),
    };
    this.hints = hints;
  }

  challenge(): string {
    return this.encoder().encode(this.rawChallenge());
  }

  /** @internal */
  protected attributes(): string[] {
    return ["challenge", "timeout", "extensions", "hints"];
  }

  /** @internal */
  protected encoder(): Encoder {
    return this.relyingParty.encoder;
  }

  /** @internal */
  protected rawChallenge(): Uint8Array {
    return (this._rawChallenge ??= SecureRandom.randomBytes(Options.CHALLENGE_LENGTH));
  }

  /** @internal */
  protected defaultTimeout(): number {
    return this.relyingParty.credentialOptionsTimeout;
  }

  /** @internal */
  protected defaultExtensions(): Record<string, unknown> {
    return {};
  }

  /** @internal */
  protected asPublicKeyDescriptors(ids: string | readonly string[]): PublicKeyDescriptor[] {
    return (Array.isArray(ids) ? ids : [ids]).map((id) => ({
      type: WebAuthn.TYPE_PUBLIC_KEY,
      id,
    }));
  }
}

include(Options, JSONSerializer);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Options, null, "WebAuthn::PublicKeyCredential::Options"]]);
