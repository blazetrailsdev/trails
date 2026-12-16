import { JWA as JWTJWASeat } from "../namespaces.js";
import { include } from "@blazetrails/ruby-compat/include";
import { SigningAlgorithm } from "./signing-algorithm.js";

export class None {
  /** @internal */
  _alg: string;

  constructor() {
    this._alg = "none";
  }

  sign(..._args: unknown[]): string {
    return "";
  }

  verify(..._args: unknown[]): boolean {
    return true;
  }
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type */
export interface None extends SigningAlgorithm {}

include(None, SigningAlgorithm);

(None as typeof None & typeof SigningAlgorithm.ClassMethods).registerAlgorithm(new None());

JWTJWASeat.None = None;
