import { CBOR } from "@blazetrails/cbor";
import { EOFError } from "@blazetrails/ruby-compat/eof-error";
import { FloatDomainError } from "@blazetrails/ruby-compat/float-domain-error";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { RegexpError } from "@blazetrails/ruby-compat/regexp";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { InvalidURIError } from "@blazetrails/ruby-compat/uri";
import { Error } from "./error.js";
import { Base, type KeyMap } from "./key/base.js";
import { Curve } from "./key/curve.js";
import { CurveKey } from "./key/curve-key.js";
import { EC2 } from "./key/ec2.js";
import { OKP } from "./key/okp.js";
import { RSA } from "./key/rsa.js";
import { COSE } from "./namespaces.js";

type PKey = InstanceType<typeof OpenSSL.PKey.PKey>;
type Point = InstanceType<typeof OpenSSL.PKey.EC.Point>;

export class KeyDeserializationError extends Error {}
export class MalformedKeyError extends KeyDeserializationError {}
export class UnknownKeyType extends KeyDeserializationError {}

export function serialize(pkey: PKey | Point): Uint8Array {
  return fromPkey(pkey).serialize();
}

export function fromPkey(pkey: PKey | Point): EC2 | OKP | RSA {
  if (pkey instanceof OpenSSL.PKey.EC || pkey instanceof OpenSSL.PKey.EC.Point) {
    return EC2.fromPkey(pkey);
  } else if (pkey instanceof OpenSSL.PKey.RSA) {
    return RSA.fromPkey(pkey);
  } else if (pkey instanceof OpenSSL.PKey.PKey) {
    return OKP.fromPkey(pkey);
  } else {
    throw new RuntimeError(`Unsupported ${rbObjClassname(pkey)} object`);
  }
}

export function deserialize(data: Uint8Array): EC2 | OKP | RSA {
  const map = cborDecode(data) as KeyMap;

  const kty = hashAref(map, Base.LABEL_KTY);
  switch (kty) {
    case OKP.KTY_OKP:
      return OKP.fromMap(map);
    case EC2.KTY_EC2:
      return EC2.fromMap(map);
    case RSA.KTY_RSA:
      return RSA.fromMap(map);
    case null:
      throw new UnknownKeyType("Missing required key type kty label");
    default:
      throw new UnknownKeyType(`Unsupported or unknown key type ${String(kty)}`);
  }
}

/** @returnsUnknown PERMANENT */
export function cborDecode(data: Uint8Array): unknown {
  try {
    return CBOR.decode(data);
  } catch (e) {
    if (
      e instanceof CBOR.MalformedFormatError ||
      e instanceof EOFError ||
      e instanceof FloatDomainError ||
      e instanceof RegexpError ||
      e instanceof TypeError ||
      e instanceof InvalidURIError
    ) {
      throw new MalformedKeyError("Malformed CBOR key input", { cause: e });
    }
    throw e;
  }
}

export const Key = {
  name: "COSE::Key",
  Base,
  Curve,
  CurveKey,
  EC2,
  OKP,
  RSA,
  serialize,
  fromPkey,
  deserialize,
  cborDecode,
} as const;

COSE.KeyDeserializationError = KeyDeserializationError;
COSE.MalformedKeyError = MalformedKeyError;
COSE.UnknownKeyType = UnknownKeyType;
COSE.Key = Key;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Key, null, "COSE::Key"],
  [() => KeyDeserializationError, null, "COSE::KeyDeserializationError"],
  [() => MalformedKeyError, null, "COSE::MalformedKeyError"],
  [() => UnknownKeyType, null, "COSE::UnknownKeyType"],
]);
