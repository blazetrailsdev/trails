import { constSet } from "@blazetrails/ruby-compat/include";
import { AndroidKey } from "./attestation-statement/android-key.js";
import { Apple } from "./attestation-statement/apple.js";
import type { Base } from "./attestation-statement/base.js";
import { FidoU2f } from "./attestation-statement/fido-u2f.js";
import { AttestationStatement } from "./attestation-statement/namespaces.js";
import { None } from "./attestation-statement/none.js";
import { Packed } from "./attestation-statement/packed.js";
import { TPM } from "./attestation-statement/tpm.js";
import { Error } from "./error.js";
import { WebAuthn } from "./namespaces.js";
import type { RelyingParty } from "./relying-party.js";

export class FormatNotSupportedError extends Error {}

export const ATTESTATION_FORMAT_NONE = constSet(
  AttestationStatement,
  "ATTESTATION_FORMAT_NONE",
  "none" as const,
);
export const ATTESTATION_FORMAT_FIDO_U2F = constSet(
  AttestationStatement,
  "ATTESTATION_FORMAT_FIDO_U2F",
  "fido-u2f" as const,
);
export const ATTESTATION_FORMAT_PACKED = constSet(
  AttestationStatement,
  "ATTESTATION_FORMAT_PACKED",
  "packed" as const,
);
export const ATTESTATION_FORMAT_ANDROID_SAFETYNET = constSet(
  AttestationStatement,
  "ATTESTATION_FORMAT_ANDROID_SAFETYNET",
  "android-safetynet" as const,
);
export const ATTESTATION_FORMAT_ANDROID_KEY = constSet(
  AttestationStatement,
  "ATTESTATION_FORMAT_ANDROID_KEY",
  "android-key" as const,
);
export const ATTESTATION_FORMAT_TPM = constSet(
  AttestationStatement,
  "ATTESTATION_FORMAT_TPM",
  "tpm" as const,
);
export const ATTESTATION_FORMAT_APPLE = constSet(
  AttestationStatement,
  "ATTESTATION_FORMAT_APPLE",
  "apple" as const,
);

type StatementClass = new (statement: object, relyingParty: RelyingParty) => Base;

export const FORMAT_TO_CLASS: ReadonlyMap<string, StatementClass> = constSet(
  AttestationStatement,
  "FORMAT_TO_CLASS",
  new Map<string, StatementClass>([
    [ATTESTATION_FORMAT_NONE, None],
    [ATTESTATION_FORMAT_FIDO_U2F, FidoU2f],
    [ATTESTATION_FORMAT_PACKED, Packed],
    [ATTESTATION_FORMAT_ANDROID_KEY, AndroidKey],
    [ATTESTATION_FORMAT_TPM, TPM],
    [ATTESTATION_FORMAT_APPLE, Apple],
  ]),
);

export function from(
  format: string,
  statement: object,
  { relyingParty = WebAuthn.configuration().relyingParty }: { relyingParty?: RelyingParty } = {},
): Base {
  const klass = FORMAT_TO_CLASS.get(format);

  if (klass) {
    return new klass(statement, relyingParty);
  } else {
    throw new FormatNotSupportedError(`Unsupported attestation format '${format}'`);
  }
}

AttestationStatement.FormatNotSupportedError = FormatNotSupportedError;
AttestationStatement.from = from;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => FormatNotSupportedError, null, "WebAuthn::AttestationStatement::FormatNotSupportedError"],
]);
