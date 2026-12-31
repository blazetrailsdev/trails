import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { COSE } from "../cose.js";
import { WebAuthn } from "../namespaces.js";
import { Options, type OptionsArguments, type PublicKeyDescriptor } from "./options.js";
import { RPEntity } from "./rp-entity.js";
import { UserEntity } from "./user-entity.js";

export interface PubKeyCredParam {
  type: string;
  alg: number;
}

type Alg = string | number;

export interface CreationOptionsArguments extends OptionsArguments {
  attestation?: string | null;
  attestationFormats?: string[] | null;
  authenticatorSelection?: Record<string, unknown> | null;
  excludeCredentials?: PublicKeyDescriptor[] | null;
  exclude?: string | readonly string[] | null;
  pubKeyCredParams?: PubKeyCredParam[] | null;
  algs?: Alg | readonly Alg[] | null;
  rp?: RPEntity | { id?: string | null; name?: string | null } | Map<unknown, unknown>;
  user: UserEntity | Map<unknown, unknown> | ConstructorParameters<typeof UserEntity>[0];
}

export class CreationOptions extends Options {
  attestation: string | null;
  attestationFormats: string[] | null;
  authenticatorSelection: Record<string, unknown> | null;
  exclude: string | readonly string[] | null;
  algs: Alg | readonly Alg[] | null;
  rp: RPEntity;
  user: UserEntity;
  private readonly _excludeCredentials: PublicKeyDescriptor[] | null;
  private readonly _pubKeyCredParams: PubKeyCredParam[] | null;

  constructor({
    attestation = null,
    attestationFormats = null,
    authenticatorSelection = null,
    excludeCredentials = null,
    exclude = null,
    pubKeyCredParams = null,
    algs = null,
    rp = {},
    user,
    ...keywordArguments
  }: CreationOptionsArguments) {
    super(keywordArguments);

    this.attestation = attestation;
    this.attestationFormats = attestationFormats;
    this.authenticatorSelection = authenticatorSelection;
    this._excludeCredentials = excludeCredentials;
    this.exclude = exclude;
    this._pubKeyCredParams = pubKeyCredParams;
    this.algs = algs;
    if (rp instanceof Map || rbObjIsKindOf(rp, Hash)) {
      const hash = (
        rp instanceof Map
          ? Object.fromEntries(Array.from(rp, ([key, value]) => [rbObjAsString(key), value]))
          : { ...rp }
      ) as { id?: string | null; name?: string | null };
      hash.name ??= this.relyingParty.name;
      hash.id ??= this.relyingParty.id;
      this.rp = new RPEntity(hash as { id: string | null; name: string | null });
    } else {
      this.rp = rp as RPEntity;
    }
    if (user instanceof Map || rbObjIsKindOf(user, Hash)) {
      const hash = (
        user instanceof Map
          ? Object.fromEntries(Array.from(user, ([key, value]) => [rbObjAsString(key), value]))
          : user
      ) as ConstructorParameters<typeof UserEntity>[0];
      this.user = new UserEntity(hash);
    } else {
      this.user = user as UserEntity;
    }
  }

  excludeCredentials(): PublicKeyDescriptor[] | null {
    return this._excludeCredentials ?? this.excludeCredentialsFromExclude();
  }

  pubKeyCredParams(): PubKeyCredParam[] {
    return this._pubKeyCredParams ?? this.pubKeyCredParamsFromAlgs();
  }

  /** @internal */
  protected override attributes(): string[] {
    return super
      .attributes()
      .concat([
        "rp",
        "user",
        "pubKeyCredParams",
        "attestation",
        "attestationFormats",
        "authenticatorSelection",
        "excludeCredentials",
      ]);
  }

  /** @internal */
  private excludeCredentialsFromExclude(): PublicKeyDescriptor[] | null {
    if (this.exclude != null) {
      return this.asPublicKeyDescriptors(this.exclude);
    }
    return null;
  }

  /** @internal */
  private pubKeyCredParamsFromAlgs(): PubKeyCredParam[] {
    const algs = this.algs ?? this.relyingParty.algorithms;
    return (Array.isArray(algs) ? (algs as Alg[]) : [algs as Alg]).map((alg) => {
      const algId = typeof alg === "string" ? COSE.Algorithm.byName(alg)!.id : alg;

      return { type: WebAuthn.TYPE_PUBLIC_KEY, alg: algId };
    });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CreationOptions, null, "WebAuthn::PublicKeyCredential::CreationOptions"]]);
