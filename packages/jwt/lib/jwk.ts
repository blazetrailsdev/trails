import { JWK as JWTJWKSeat } from "./namespaces.js";
import { isPlainHash, rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { JWKError, UnsupportedKeyType } from "./error.js";
import { KeyBase } from "./jwk/key-base.js";
import { EC } from "./jwk/ec.js";
import { HMAC } from "./jwk/hmac.js";
import { RSA } from "./jwk/rsa.js";

type KeyClass = (new (key: unknown, params?: unknown, options?: object) => KeyBase) & {
  KTYS?: readonly unknown[];
};

/** @internal */
let _mappings: Map<unknown, KeyClass> | null = null;
/** @internal */
let _classes: KeyClass[] | undefined;

export const JWK = {
  createFrom(key: unknown, params: unknown = null, options: object = {}): KeyBase {
    if (isPlainHash(key)) {
      const jwkKty = key.kty;
      if (jwkKty == null || jwkKty === false) throw new JWKError("Key type (kty) not provided");

      const kty = String(jwkKty);
      const klass = JWK.mappings().get(kty);
      if (klass === undefined) throw new UnsupportedKeyType(`Key type ${kty} not supported`);
      return new klass(key, params, options);
    }

    const klass = rbObjClass(key);
    const mapped = JWK.mappings().get(klass);
    if (mapped === undefined) throw new JWKError(`Cannot create JWK from a ${rbModName(klass)}`);
    return new mapped(key, params, options);
  },

  classes(): KeyClass[] {
    _mappings = null;
    return (_classes ??= []);
  },

  new(key: unknown, params: unknown = null, options: object = {}): KeyBase {
    return JWK.createFrom(key, params, options);
  },

  import(key: unknown, params: unknown = null, options: object = {}): KeyBase {
    return JWK.createFrom(key, params, options);
  },

  /** @internal */
  mappings(): Map<unknown, KeyClass> {
    return (_mappings ??= JWK.generateMappings());
  },

  /** @internal */
  generateMappings(): Map<unknown, KeyClass> {
    const hash = new Map<unknown, KeyClass>();
    for (const klass of JWK.classes()) {
      if (!("KTYS" in klass)) continue;

      for (const kty of rbFArray(klass.KTYS)) hash.set(kty, klass);
    }
    return hash;
  },
};

JWK.classes().push(
  EC as unknown as KeyClass,
  RSA as unknown as KeyClass,
  HMAC as unknown as KeyClass,
);

Object.assign(JWTJWKSeat, JWK);
