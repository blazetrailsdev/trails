import type { Base } from "./algorithm/base.js";
import { ECDSA } from "./algorithm/ecdsa.js";
import { EdDSA } from "./algorithm/eddsa.js";
import { RSAPSS } from "./algorithm/rsa-pss.js";
import type { SignatureAlgorithm } from "./algorithm/signature-algorithm.js";
import { COSE } from "./namespaces.js";

const registeredById = new Map<unknown, SignatureAlgorithm>();
const registeredByName = new Map<unknown, SignatureAlgorithm>();

export function register(algorithm: SignatureAlgorithm): SignatureAlgorithm {
  registeredById.set(algorithm.id, algorithm);
  registeredByName.set(algorithm.name, algorithm);
  return algorithm;
}

export function find(idOrName: Base["id"] | Base["name"] | null): SignatureAlgorithm | null {
  return byId(idOrName) || byName(idOrName);
}

export function byId(id: unknown): SignatureAlgorithm | null {
  return registeredById.get(id) ?? null;
}

export function byName(name: unknown): SignatureAlgorithm | null {
  return registeredByName.get(name) ?? null;
}

register(new ECDSA(-7, "ES256", { hashFunction: "SHA256", curveName: "P-256" }));
register(new ECDSA(-35, "ES384", { hashFunction: "SHA384", curveName: "P-384" }));
register(new ECDSA(-36, "ES512", { hashFunction: "SHA512", curveName: "P-521" }));
register(new ECDSA(-47, "ES256K", { hashFunction: "SHA256", curveName: "secp256k1" }));
register(new EdDSA(-8, "EdDSA"));
register(new RSAPSS(-37, "PS256", { hashFunction: "SHA256", saltLength: 32 }));
register(new RSAPSS(-38, "PS384", { hashFunction: "SHA384", saltLength: 48 }));
register(new RSAPSS(-39, "PS512", { hashFunction: "SHA512", saltLength: 64 }));

export const Algorithm = {
  name: "COSE::Algorithm",
  register,
  find,
  byId,
  byName,
} as const;

COSE.Algorithm = Algorithm;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Algorithm, null, "COSE::Algorithm"]]);
