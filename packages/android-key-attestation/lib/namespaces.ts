import { TopLevel } from "@blazetrails/ruby-compat/object";
import type {
  CertificateVerificationError,
  ChallengeMismatchError,
  Error,
  ExtensionMissingError,
  GEM_ROOT,
} from "./android-key-attestation.js";
import type { AuthorizationList } from "./authorization-list.js";
import type { KeyDescription } from "./key-description.js";
import type { Statement } from "./statement.js";
import type { VERSION } from "./version.js";

export const AndroidKeyAttestation = { name: "AndroidKeyAttestation" } as {
  readonly name: string;
  Error: typeof Error;
  ExtensionMissingError: typeof ExtensionMissingError;
  ChallengeMismatchError: typeof ChallengeMismatchError;
  CertificateVerificationError: typeof CertificateVerificationError;
  GEM_ROOT: typeof GEM_ROOT;
  AuthorizationList: typeof AuthorizationList;
  KeyDescription: typeof KeyDescription;
  Statement: typeof Statement;
  VERSION: typeof VERSION;
};

TopLevel.AndroidKeyAttestation = AndroidKeyAttestation;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    AndroidKeyAttestation?: typeof AndroidKeyAttestation;
  }
}
