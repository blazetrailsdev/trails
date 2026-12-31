import { File } from "@blazetrails/ruby-compat/file";
import { constSet } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { AndroidKeyAttestation } from "./namespaces.js";

export class Error extends StandardError {}
export class ExtensionMissingError extends Error {}
export class ChallengeMismatchError extends Error {}
export class CertificateVerificationError extends Error {}

export const GEM_ROOT = File.dirname(decodeURIComponent(new URL(import.meta.url).pathname));

AndroidKeyAttestation.Error = Error;
AndroidKeyAttestation.ExtensionMissingError = ExtensionMissingError;
AndroidKeyAttestation.ChallengeMismatchError = ChallengeMismatchError;
AndroidKeyAttestation.CertificateVerificationError = CertificateVerificationError;
constSet(AndroidKeyAttestation, "GEM_ROOT", GEM_ROOT);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => CertificateVerificationError, null, "AndroidKeyAttestation::CertificateVerificationError"],
  [() => ChallengeMismatchError, null, "AndroidKeyAttestation::ChallengeMismatchError"],
  [() => Error, null, "AndroidKeyAttestation::Error"],
  [() => ExtensionMissingError, null, "AndroidKeyAttestation::ExtensionMissingError"],
]);
