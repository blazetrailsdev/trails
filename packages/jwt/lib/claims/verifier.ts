import { Claims as JWTClaimsSeat } from "../namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { Numeric } from "./numeric.js";

type VerifierBuilder = (options: Record<string, unknown>) => {
  verifyBang(o: { context: unknown }): void;
};

const VERIFIERS: Readonly<Record<string, VerifierBuilder>> = Object.freeze({
  numeric: () => new Numeric() as never,
});

export const Verifier = {
  verifyBang(context: unknown, ...options: unknown[]): null {
    Verifier.iterateVerifiers(options, (verifier, verifierOptions) => {
      Verifier.verifyOneBang(context, verifier, verifierOptions);
    });
    return null;
  },

  /** @internal */
  iterateVerifiers(
    options: unknown[],
    block: (verifier: string, verifierOptions: Record<string, unknown>) => void,
  ): void {
    for (const element of options) {
      if (rbObjIsKindOf(element, Hash)) {
        for (const key of Object.keys(element as object)) {
          block(key, element as Record<string, unknown>);
        }
      } else {
        block(String(element), {});
      }
    }
  },

  /** @internal */
  verifyOneBang(context: unknown, verifier: string, options: Record<string, unknown>): void {
    const verifierBuilder = fetch(
      VERIFIERS,
      verifier,
      block((): VerifierBuilder => {
        throw new ArgumentError(`${verifier} not a valid claim verifier`);
      }),
    );
    verifierBuilder(options ?? {}).verifyBang({ context });
  },
};

JWTClaimsSeat.Verifier = Verifier;
